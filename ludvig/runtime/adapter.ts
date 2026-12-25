export function themeCSS(themes: Record<string,Record<string,string>>): string {
  return Object.entries(themes).map(([name,tokens])=>{
    const selector = name === "ink" ? ":root" : "[data-theme="+name+"]"
    const scheme = name === "ink" ? "dark" : "light"
    const declarations = Object.entries(tokens).map(([key,v])=>"--"+key+":"+v+";").join("")
    return selector+"{color-scheme:"+scheme+";"+declarations+"}"
  }).join("\n")
}
