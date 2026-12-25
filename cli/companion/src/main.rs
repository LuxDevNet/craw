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
    Memory,
    Remember,
}

const PANES: &[(Pane, &str, &str)] = &[
    (Pane::Scrape, "Scrape", "Paste public URLs separated by spaces."),
    (Pane::Jobs, "Jobs", "Enter a role or keyword to search with Unjobbed."),
    (Pane::Noa, "Noa", "Enter a prompt for the configured Noa agent."),
    (Pane::Machines, "VMs", "Enter list, boat URL... or agent37 URL... to run remotely."),
    (Pane::Kirby, "Kirby", "Enter one https://github.com/owner/repo target for Kirby."),
    (Pane::Plugins, "Plugins", "Enter list to inspect the plugin registry."),
    (Pane::Records, "Records", "Enter a run number to inspect captured output."),
    (Pane::Memory, "Memory", "Search your Cognitium memory with a phrase."),
    (Pane::Remember, "Remember", "Enter a note to store in Cognitium. Do not include secrets."),
    (Pane::Terminal, "Terminal", "open · local shell | attach NAME · persistent tmux | exit · return"),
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
        Pane::Jobs | Pane::Noa | Pane::Memory | Pane::Remember => {
            if input.starts_with('-') { return Err("Input cannot start with an option.".into()); }
            argv.push(match pane {
                Pane::Noa => "ask",
                Pane::Memory => "memory",
                Pane::Remember => "remember",
                _ => "jobs",
            }.to_owned());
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
    #[cfg(windows)]
    let installed = [
        env::var_os("npm_config_prefix").map(PathBuf::from),
        env::var_os("APPDATA").map(|p| PathBuf::from(p).join("npm")),
    ].into_iter().flatten()
        .map(|p| p.join("node_modules/@agnamo/craw/bin/craw.js"))
        .find(|p| p.is_absolute() && p.is_file());
    #[cfg(not(windows))]
    let installed: Option<PathBuf> = None;
    if let Some(script) = configured.or(dev).or(installed) {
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

fn run(id: usize, pane: Pane, argv: &[String], motion: bool) -> io::Result<Run> {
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
        if motion {
            let now = start.elapsed().as_secs_f32();
            print!("\r{}   {:>5.1}s   \x1b[0m", cloud(24, now), now);
            let _ = io::stdout().flush();
        }
        thread::sleep(Duration::from_millis(90));
    };
    if motion { println!("\r\x1b[2K"); }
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

fn cloud(width: usize, t: f32) -> String {
    let mut out = String::with_capacity(width * 32);
    for i in 0..width {
        let x = i as f32 / width as f32;
        let w = 0.50 + 0.24 * (9.0*x+t*1.6).sin() + 0.15 * (17.0*x-t).cos()
            + 0.11 * (34.0*x+t*2.5).sin();
        let v = w.clamp(0.0, 1.0);
        let ch = ['·','░','▒','▓','█'][(v*4.99) as usize];
        out.push_str(&format!("\x1b[38;2;{};{};{}m{}",
            (186.0*v*v) as u8, (65.0+190.0*v) as u8, (91.0*(1.0-v)) as u8, ch));
    }
    out.push_str("\x1b[0m");
    out
}

fn session(name: &str) -> Result<String, String> {
    if name.is_empty() || name.len() > 32 || !name.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_') {
        return Err("Name must contain 1–32 letters, digits, dashes or underscores.".into());
    }
    Ok(format!("craw-{name}"))
}

fn view(entry: &Run, width: usize, rows: usize, page: usize, filter: &str, lens: bool) -> Vec<String> {
    let mut text = clean(&String::from_utf8_lossy(&entry.stdout));
    if !entry.stderr.is_empty() {
        text.push_str("\n── stderr ──\n");
        text.push_str(&clean(&String::from_utf8_lossy(&entry.stderr)));
    }
    let mut result = Vec::new();
    let mut skipped = page.saturating_mul(rows);
    let needle = filter.to_lowercase();
    for line in text.lines() {
        let line = if lens {
            let line = line.trim();
            if !["\"title\":","\"url\":","\"company\":","\"location\":","\"content\":","\"message\":","\"status\":","\"name\":","\"label\":","\"available\":"].iter().any(|key| line.starts_with(*key)) {
                continue;
            }
            line.trim_end_matches(',')
        } else { line };
        if !needle.is_empty() && !line.to_lowercase().contains(&needle) { continue; }
        let mut chars = line.chars().peekable();
        loop {
            let piece: String = chars.by_ref().take(width).collect();
            if skipped > 0 { skipped -= 1; } else {
                result.push(piece.replace('\t', " "));
                if result.len() >= rows { return result; }
            }
            if chars.peek().is_none() { break; }
        }
    }
    result
}

const HELP: &str = "craw-companion · terminal workspace
/scrape /jobs /noa /vms /kirby /plugins /memory /remember /records /terminal
/split ID · compare outputs    /solo · focus      /find TEXT · filter
/lens · record fields          /raw · full text   /find · reset filter
/next /prev · page             /save FILE · export to a new file
/history TEXT · search runs    /diagnose · ask NOA about the exit status
/clear · forget runs           /quit · exit       /help · shortcuts
Use /terminal then open for an interactive shell or attach NAME for tmux.";

struct Workspace {
    pane: Pane,
    history: VecDeque<Run>,
    selected: Option<usize>,
    page: usize,
    next_id: usize,
    note: String,
    color: bool,
    interactive: bool,
    pinned: Option<usize>,
    filter: String,
    lens: bool,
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
        let badge = if self.color {
            cloud(width.saturating_sub(35), self.next_id as f32 * 0.5)
        } else { String::new() };
        println!("{}  /  LOCAL    {}    {:02} RUNS", self.accent("● Craw"), badge, self.history.len());
        println!("{border}");
        for entries in PANES.chunks(((width-1) / 11).clamp(3,5)) {
            let mut line = String::new();
            for &(pane, name, _) in entries {
                let tab = format!("{:<11}", format!("/{name}"));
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
        let rows = height.saturating_sub(14 + if self.pane == Pane::Records { self.history.len() } else { 0 }).max(3);
        if let Some(entry) = self.active() {
            let pin = self.pinned.and_then(|id| self.history.iter().find(|r| r.id == id))
                .filter(|other| other.id != entry.id);
            let lens = if self.lens { "fields" } else { "raw" };
            if let Some(other) = pin {
                let col = (width-4)/2;
                let left = view(entry,col,rows,self.page,&self.filter,self.lens);
                let right = view(other,col,rows,self.page,&self.filter,self.lens);
                let first = format!("#{} / {}",entry.id,describe(entry.pane).0);
                let second = format!("#{} / {}",other.id,describe(other.pane).0);
                println!("{}",self.accent(&format!("{first:<col$} │ {second}")));
                for i in 0..left.len().max(right.len()) {
                    let l = left.get(i).map(String::as_str).unwrap_or_default();
                    let r = right.get(i).map(String::as_str).unwrap_or_default();
                    println!("{l:<col$} │ {r}");
                }
                if left.is_empty() && right.is_empty() { println!("No rows here. Use /raw or /prev."); }
            } else {
                println!("{}",self.accent(&entry.summary()));
                let lines = view(entry,width-2,rows,self.page,&self.filter,self.lens);
                if lines.is_empty() { println!("No rows here. Use /raw or /prev."); }
                for row in lines { println!("{row}"); }
            }
            let filter = if self.filter.is_empty() {String::new()} else {format!(" · contains {}",self.filter)};
            println!("{lens} · page {}{filter}",self.page.saturating_add(1));
        }
        println!("{border}");
        println!("/split ID  /lens  /find  /save  /help  /q");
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
        if let Some(id) = line.strip_prefix("/split ") {
            let number: usize = id.trim().trim_start_matches('#').parse().map_err(|_| "Use /split ID.")?;
            if !self.history.iter().any(|r| r.id == number) { return Err("Run unavailable.".into()); }
            self.pinned = Some(number);
            self.page = 0;
            self.note = format!("Pinned #{number}. Select another run or start a new one.");
            return Ok(());
        }
        if line == "/find" || line.starts_with("/find ") {
            self.filter = clean(line[5..].trim()).chars().take(100).collect();
            self.page = 0;
            return Ok(());
        }
        if line == "/history" || line.starts_with("/history ") {
            let term = line[8..].trim().to_lowercase();
            self.note = self.history.iter().filter(|r|
                r.summary().to_lowercase().contains(&term) ||
                String::from_utf8_lossy(&r.stdout).to_lowercase().contains(&term))
                .map(Run::summary).collect::<Vec<_>>().join("\n");
            if self.note.is_empty() { self.note = "No matches.".into(); }
            return Ok(());
        }
        if line == "/diagnose" {
            let entry = self.active().ok_or("Select a run first.")?;
            if entry.status == "ok" { return Err("Selected command exited successfully.".into()); }
            let prompt = format!("Craw {} exited with {}. Suggest read-only checks. No command input or output is available.", describe(entry.pane).0, entry.status);
            self.pane = Pane::Noa;
            return self.handle(&prompt);
        }
        match line {
            "/help" => { self.note = HELP.into(); return Ok(()); }
            "/solo" => { self.pinned = None; self.page = 0; return Ok(()); }
            "/lens" => { self.lens = true; self.page = 0; return Ok(()); }
            "/raw" => { self.lens = false; self.filter.clear(); self.page = 0; return Ok(()); }
            "" => return Ok(()),
            "/clear" => {
                self.history.clear();
                self.filter.clear();
                self.pinned = None;
                self.lens = false;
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
            if let Some(raw) = line.strip_prefix("attach ") {
                let name = session(raw.trim())?;
                let status = Command::new("tmux").args(["new-session","-A","-s",&name])
                    .status().map_err(|e| format!("tmux required for persistent sessions · {e}"))?;
                self.note = format!("{name} · {status}");
                return Ok(());
            }
            if line != "open" { return Err(describe(self.pane).1.to_owned()); }
            println!("Local shell · exit returns to Craw");
            return shell().map_err(|err| err.to_string());
        }
        let argv = args(self.pane, line)?;
        println!("Running {}…", describe(self.pane).0);
        let item = run(self.next_id, self.pane, &argv, self.color && env::var_os("CRAW_REDUCED_MOTION").is_none()).map_err(|err| format!("Craw CLI · {err}"))?;
        self.selected = Some(item.id);
        self.next_id += 1;
        self.page = 0;
        self.history.push_front(item);
        self.history.truncate(HISTORY);
        Ok(())
    }
}

fn main() -> io::Result<()> {
    if let Some(arg) = env::args_os().nth(1) {
        match arg.to_str() {
            Some("--version" | "-V") => println!("craw-companion {}", env!("CARGO_PKG_VERSION")),
            Some("--help" | "-h") => println!("{HELP}"),
            _ => return Err(io::Error::new(io::ErrorKind::InvalidInput,"Use --help or --version.")),
        }
        return Ok(());
    }
    let interactive = io::stdin().is_terminal() && io::stdout().is_terminal();
    let mut app = Workspace {
        pane: Pane::Scrape, history: VecDeque::new(), selected: None, page: 0, next_id: 1,
        note: String::new(), interactive, pinned: None, filter: String::new(), lens: false,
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

    #[test]
    fn memory_uses_explicit_separate_commands() {
        for (pane, command) in [(Pane::Memory, "memory"), (Pane::Remember, "remember")] {
            let note = "keep alpha; avoid $shell";
            assert_eq!(args(pane,note).unwrap(), [command,note]);
            assert!(args(pane,"--all").is_err());
        }
    }

    #[test]
    fn sessions_are_namespaced_and_literal() {
        assert_eq!(session("work-42").unwrap(),"craw-work-42");
        for name in ["", "two words", "../escape", "a;b", "status|sh", "a\nb"] {
            assert!(session(name).is_err());
        }
    }

    #[test]
    fn lens_filters_before_pagination() {
        let run = Run { id: 1, pane: Pane::Scrape, elapsed: Duration::ZERO, status: "ok".into(),
            stdout: b"{\n  \"title\": \"Alpha\",\n  \"text\": \"ignored\",\n  \"url\": \"https://example.org/\"\n}".to_vec(),
            stderr: Vec::new(), truncated: false };
        assert_eq!(view(&run,60,1,0,"",true), ["\"title\": \"Alpha\""]);
        assert_eq!(view(&run,60,1,1,"",true), ["\"url\": \"https://example.org/\""]);
        assert_eq!(view(&run,60,2,0,"alpha",true).len(),1);
        assert!(view(&run,60,2,0,"ignored",true).is_empty());
        assert_eq!(view(&run,60,2,0,"ignored",false).len(),1);
    }

    #[test]
    fn plasma_moves_and_resets_style() {
        assert_ne!(cloud(24,0.0),cloud(24,1.5));
        assert!(cloud(24,0.0).ends_with("\x1b[0m"));
    }
}
