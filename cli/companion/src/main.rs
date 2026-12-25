use std::{
    collections::VecDeque,
    env,
    fs::OpenOptions,
    io::{self, IsTerminal, Read, Write},
    path::PathBuf,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

const LIMIT: usize = 2 * 1024 * 1024;
const HISTORY: usize = 12;
const TIMEOUT: Duration = Duration::from_secs(180);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Pane {
    Scrape,
    Jobs,
    Noa,
    Machines,
    Kirby,
    Plugins,
    Records,
    Terminal,
}

const PANES: &[(Pane, &str, &str)] = &[
    (Pane::Scrape, "Scrape", "Paste public URLs separated by spaces."),
    (Pane::Jobs, "Jobs", "Enter a role or keyword to search with Unjobbed."),
    (Pane::Noa, "Noa", "Enter a prompt for the configured Noa agent."),
    (Pane::Machines, "VMs", "Enter list, boat URL... or agent37 URL... to run remotely."),
    (Pane::Kirby, "Kirby", "Enter one https://github.com/owner/repo target for Kirby."),
    (Pane::Plugins, "Plugins", "Enter list to inspect the plugin registry."),
    (Pane::Records, "Records", "Enter a run number to inspect captured output."),
    (Pane::Terminal, "Terminal", "Enter open to start a local shell. Type exit there to return."),
];

fn describe(pane: Pane) -> (&'static str, &'static str) {
    PANES.iter().find(|e| e.0 == pane).map(|e| (e.1, e.2)).unwrap()
}

fn clean(text: &str) -> String {
    text.chars().filter(|c| {
        *c == '\n' || *c == '\t' ||
        (!c.is_control() && !matches!(*c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'))
    }).collect()
}

fn urls(text: &str) -> Result<Vec<String>, String> {
    let mut output: Vec<String> = Vec::new();
    for url in text.split_whitespace() {
        let body = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://"))
            .ok_or("Each URL must start with http:// or https://.")?;
        let authority = body.split(['/', '?', '#']).next().unwrap_or_default();
        if authority.is_empty() || authority.contains('@') || url.contains('\\') {
            return Err("Enter URLs without embedded credentials or backslashes.".into());
        }
        if !output.iter().any(|s| s == url) {
            output.push(url.to_owned());
        }
    }
    if output.is_empty() || output.len() > 20 {
        return Err("Enter 1 to 20 distinct URLs.".into());
    }
    Ok(output)
}

fn args(pane: Pane, text: &str) -> Result<Vec<String>, String> {
    let input = text.trim();
    if input.is_empty() || input.len() > 16_384 || input.chars().any(char::is_control) {
        return Err("Use 1–16,384 bytes of single-line input.".into());
    }
    let mut argv: Vec<String> = Vec::new();
    match pane {
        Pane::Scrape => {
            argv.push("direct".to_owned());
            argv.extend(urls(input)?);
        }
        Pane::Kirby => {
            let mut targets = urls(input)?;
            if targets.len() != 1 || !targets[0].starts_with("https://github.com/") {
                return Err("Kirby takes one GitHub repository URL.".into());
            }
            argv.push("kirby".to_owned());
            argv.append(&mut targets);
        }
        Pane::Jobs | Pane::Noa => {
            if input.starts_with('-') { return Err("Input cannot start with an option.".into()); }
            argv.push((if pane == Pane::Noa { "ask" } else { "jobs" }).to_owned());
            argv.push(input.to_owned());
        }
        Pane::Machines if input == "list" => argv.push("vms".into()),
        Pane::Machines => {
            let (provider, targets) = input.split_once(' ').ok_or("Use provider URL...")?;
            if !matches!(provider, "boat" | "agent37") {
                return Err("Choose boat or agent37.".into());
            }
            argv.extend(["vm".to_owned(), provider.to_owned()]);
            argv.extend(urls(targets)?);
        }
        Pane::Plugins if input == "list" => argv.extend(["plugins".to_owned(), "--json".to_owned()]),
        _ => return Err(describe(pane).1.to_owned()),
    }
    Ok(argv)
}

fn cli() -> io::Result<Command> {
    let configured = env::var_os("CRAW_CLI_JS").map(PathBuf::from);
    let exe = env::current_exe()?;
    let dev = exe.ancestors().nth(2)
        .filter(|dir| dir.ends_with("cli/companion/target"))
        .and_then(|target| target.ancestors().nth(3))
        .map(|root| root.join("bin/craw.js"))
        .filter(|file| file.is_file());
    if let Some(script) = configured.or(dev) {
        if !script.is_absolute() || !script.is_file() {
            return Err(io::Error::new(io::ErrorKind::NotFound, "CRAW_CLI_JS must point to an absolute Craw entry file"));
        }
        let mut cmd = Command::new(env::var_os("CRAW_NODE").unwrap_or_else(|| "node".into()));
        cmd.arg(script);
        Ok(cmd)
    } else if cfg!(windows) {
        Err(io::Error::new(io::ErrorKind::NotFound, "Set CRAW_CLI_JS to the full path of bin/craw.js"))
    } else {
        Ok(Command::new("craw"))
    }
}

fn read_stream(mut reader: impl Read) -> io::Result<(Vec<u8>, bool)> {
    let mut bytes = Vec::new();
    let mut buffer = [0; 8192];
    let mut truncated = false;
    loop {
        let n = reader.read(&mut buffer)?;
        if n == 0 { break; }
        let take = n.min(LIMIT - bytes.len());
        bytes.extend_from_slice(&buffer[..take]);
        truncated |= take < n;
    }
    Ok((bytes, truncated))
}

struct Run {
    id: usize,
    pane: Pane,
    elapsed: Duration,
    status: String,
    stdout: Vec<u8>,
    stderr: Vec<u8>,
    truncated: bool,
}

impl Run {
    fn summary(&self) -> String {
        format!("#{:03}  {:10}  {:14}  {:>6.2}s  {:>8} B{}",
            self.id, describe(self.pane).0, self.status, self.elapsed.as_secs_f64(),
            self.stdout.len(), if self.truncated { "  truncated" } else { "" })
    }

    fn save(&self, path: &str) -> io::Result<()> {
        if self.truncated || self.stdout.is_empty() {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "Complete stdout unavailable"));
        }
        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        options.open(path)?.write_all(&self.stdout)
    }
}

fn run(id: usize, pane: Pane, argv: &[String]) -> io::Result<Run> {
    let start = Instant::now();
    let mut child = cli()?.args(argv).stdin(Stdio::null()).stdout(Stdio::piped())
        .stderr(Stdio::piped()).spawn()?;
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    let out = thread::spawn(move || read_stream(stdout));
    let err = thread::spawn(move || read_stream(stderr));
    let status = loop {
        if let Some(exit) = child.try_wait()? {
            break if exit.success() { "ok".to_owned() } else { exit.to_string() };
        }
        if start.elapsed() >= TIMEOUT {
            let _ = child.kill();
            child.wait()?;
            break "timeout".to_owned();
        }
        thread::sleep(Duration::from_millis(60));
    };
    let join_deadline = Instant::now() + Duration::from_secs(2);
    while !out.is_finished() || !err.is_finished() {
        if Instant::now() >= join_deadline {
            return Err(io::Error::new(io::ErrorKind::TimedOut, "Child output remains open"));
        }
        thread::sleep(Duration::from_millis(20));
    }
    let (stdout, short_out) = out.join().map_err(|_| io::Error::other("stdout reader stopped"))??;
    let (stderr, short_err) = err.join().map_err(|_| io::Error::other("stderr reader stopped"))??;
    Ok(Run { id, pane, status, elapsed: start.elapsed(), stdout, stderr, truncated: short_out || short_err })
}

fn shell() -> io::Result<()> {
    #[cfg(windows)]
    let status = Command::new("pwsh.exe").arg("-NoLogo").status()
        .or_else(|_| Command::new("powershell.exe").arg("-NoLogo").status())?;
    #[cfg(not(windows))]
    let status = Command::new(env::var_os("SHELL").filter(|s| std::path::Path::new(s).is_absolute())
        .unwrap_or_else(|| "/bin/sh".into())).arg("-i").status()?;
    println!("Local shell · {status}");
    Ok(())
}

struct Workspace {
    pane: Pane,
    history: VecDeque<Run>,
    selected: Option<usize>,
    page: usize,
    next_id: usize,
    note: String,
    color: bool,
    interactive: bool,
}

impl Workspace {
    fn accent(&self, label: &str) -> String {
        if self.color { format!("\x1b[1;38;2;184;255;0m{label}\x1b[0m") }
        else { label.to_owned() }
    }

    fn active(&self) -> Option<&Run> {
        let id = self.selected?;
        self.history.iter().find(|entry| entry.id == id)
    }

    fn draw(&mut self) -> io::Result<()> {
        let width = env::var("COLUMNS").ok().and_then(|s| s.parse::<usize>().ok())
            .unwrap_or(80).clamp(42, 130);
        let height = env::var("LINES").ok().and_then(|s| s.parse::<usize>().ok())
            .unwrap_or(25).clamp(18, 60);
        let border = "─".repeat(width - 1);
        if self.interactive && env::var("TERM").ok().as_deref() != Some("dumb") {
            print!("\x1b[2J\x1b[H");
        }
        println!("{}   /   LOCAL    ·    {} captured runs", self.accent("●  Craw"), self.history.len());
        println!("{border}");
        for entries in PANES.chunks(4) {
            let mut line = String::new();
            for &(pane, name, _) in entries {
                let tab = format!("{:<10}", format!("/{name}"));
                line.push_str(&if self.pane == pane { self.accent(&tab) } else { tab });
            }
            println!("{line}");
        }
        println!("{border}");
        if self.pane == Pane::Records {
            if self.history.is_empty() { println!("No captured runs in this session."); }
            for entry in &self.history {
                if Some(entry.id) == self.selected { println!("{}", self.accent(&entry.summary())); }
                else { println!("{}", entry.summary()); }
            }
        }
        let rows = height.saturating_sub(12 + if self.pane == Pane::Records { self.history.len() } else { 0 }).max(4);
        if let Some(entry) = self.active() {
            let mut output = clean(&String::from_utf8_lossy(&entry.stdout));
            if !entry.stderr.is_empty() {
                output.push_str("\n── stderr ──\n");
                output.push_str(&clean(&String::from_utf8_lossy(&entry.stderr)));
            }
            let start = self.page.saturating_mul(rows);
            let mut chunks = output.split('\n').flat_map(|line| {
                let mut parts = Vec::new();
                let mut current = String::new();
                for (i, c) in line.chars().enumerate() {
                    if i > 0 && i % (width - 2) == 0 { parts.push(std::mem::take(&mut current)); }
                    current.push(c);
                }
                parts.push(current);
                parts
            }).skip(start).peekable();
            println!("{} · page {}", entry.summary(), self.page + 1);
            if chunks.peek().is_none() { println!("End of output. Use /prev."); }
            for row in chunks.take(rows) { println!("{row}"); }
        }
        println!("{border}");
        println!("/prev  /next  /save FILE  /clear  /quit");
        println!("{}", describe(self.pane).1);
        if !self.note.is_empty() { println!("{}", clean(&self.note)); }
        print!("{} › ", self.accent(describe(self.pane).0));
        io::stdout().flush()
    }

    fn handle(&mut self, line: &str) -> Result<(), String> {
        self.note.clear();
        let lower = line.to_ascii_lowercase();
        if let Some(&(pane, _, _)) = PANES.iter().find(|e| lower == format!("/{}", e.1.to_ascii_lowercase())) {
            self.pane = pane;
            if pane != Pane::Records {
                self.selected = self.history.iter().find(|e| e.pane == pane).map(|e| e.id);
            }
            self.page = 0;
            return Ok(());
        }
        match line {
            "" => return Ok(()),
            "/clear" => {
                self.history.clear();
                self.selected = None;
                self.page = 0;
                return Ok(());
            }
            "/next" => { self.page = self.page.saturating_add(1); return Ok(()); }
            "/prev" => { self.page = self.page.saturating_sub(1); return Ok(()); }
            _ => {}
        }
        if let Some(file) = line.strip_prefix("/save ") {
            let run = self.active().ok_or("Select a run first.")?;
            run.save(file.trim()).map_err(|err| err.to_string())?;
            self.note = format!("Wrote {}", file.trim());
            return Ok(());
        }
        if line.starts_with('/') { return Err("Unknown command. Choose a pane from the menu.".into()); }
        if self.pane == Pane::Records {
            let id: usize = line.trim_start_matches('#').parse().map_err(|_| "Enter a run number.")?;
            if !self.history.iter().any(|run| run.id == id) { return Err("Run unavailable.".into()); }
            self.selected = Some(id);
            self.page = 0;
            return Ok(());
        }
        if self.pane == Pane::Terminal {
            if !self.interactive { return Err("Local shell requires an interactive terminal.".into()); }
            if line != "open" { return Err(describe(self.pane).1.to_owned()); }
            println!("Local shell · exit returns to Craw");
            return shell().map_err(|err| err.to_string());
        }
        let argv = args(self.pane, line)?;
        println!("Running {}…", describe(self.pane).0);
        let item = run(self.next_id, self.pane, &argv).map_err(|err| format!("Craw CLI · {err}"))?;
        self.selected = Some(item.id);
        self.next_id += 1;
        self.page = 0;
        self.history.push_front(item);
        self.history.truncate(HISTORY);
        Ok(())
    }
}

fn main() -> io::Result<()> {
    if env::args_os().nth(1).is_some() {
        println!("craw-companion\nLaunch without arguments. Use /Scrape, /Jobs, /Noa, /VMs, /Kirby, /Plugins, /Records, /Terminal or /quit.");
        return Ok(());
    }
    let interactive = io::stdin().is_terminal() && io::stdout().is_terminal();
    let mut app = Workspace {
        pane: Pane::Scrape, history: VecDeque::new(), selected: None, page: 0, next_id: 1,
        note: String::new(), interactive,
        color: interactive && env::var_os("NO_COLOR").is_none() && env::var("TERM").ok().as_deref() != Some("dumb"),
    };
    loop {
        app.draw()?;
        let mut text = String::new();
        if io::stdin().read_line(&mut text)? == 0 { break; }
        let input = text.trim();
        if matches!(input, "/q" | "/quit") { break; }
        if let Err(message) = app.handle(input) { app.note = message; }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn direct_keeps_query_case_and_deduplicates() {
        let url = "https://example.org/A?Value=AZ&x=1";
        assert_eq!(args(Pane::Scrape, &format!("{url} {url}")).unwrap(), ["direct", url]);
    }

    #[test]
    fn words_are_data_not_commands() {
        let input = "find $items; echo 'quoted' | more";
        assert_eq!(args(Pane::Noa, input).unwrap(), ["ask", input]);
        assert_eq!(args(Pane::Jobs, input).unwrap(), ["jobs", input]);
        assert!(args(Pane::Terminal, "open").is_err());
        assert!(args(Pane::Noa, "--config=bad").is_err());
    }

    #[test]
    fn vm_provider_selection_is_explicit() {
        assert_eq!(args(Pane::Machines, "list").unwrap(), ["vms"]);
        for provider in ["boat", "agent37"] {
            let input = format!("{provider} https://example.org/");
            assert_eq!(args(Pane::Machines, &input).unwrap(), ["vm", provider, "https://example.org/"]);
        }
        assert!(args(Pane::Machines, "ssh https://example.org").is_err());
        assert!(args(Pane::Machines, "boat --exec").is_err());
    }

    #[test]
    fn target_and_command_checks() {
        for bad in ["", "file:///tmp", "https://name:pw@host", "https://host --key"] {
            assert!(args(Pane::Scrape, bad).is_err());
        }
        assert!(args(Pane::Kirby, "https://github.com/user/repo").is_ok());
        assert!(args(Pane::Kirby, "https://github.com/user/repo https://example.org").is_err());
        assert_eq!(args(Pane::Plugins, "list").unwrap(), ["plugins", "--json"]);
    }

    #[test]
    fn output_is_inert_and_bounded() {
        assert_eq!(clean("\x1b[2Jhi\x07\u{009b}\u{202e}"), "[2Jhi");
        let (data, truncated) = read_stream(io::repeat(b'x').take((LIMIT + 10) as u64)).unwrap();
        assert_eq!(data.len(), LIMIT);
        assert!(truncated);
    }
}
