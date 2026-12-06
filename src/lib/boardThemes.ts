export interface BoardTheme { id:string; name:string; light:string; dark:string; lastMove:string; selected:string; hint:string }
export const BOARD_THEMES: BoardTheme[] = [
  {id:"dusk",name:"Orchid dusk",light:"#f3e5d7",dark:"#9a86b3",lastMove:"rgba(255,204,120,.53)",selected:"rgba(255,204,120,.82)",hint:"rgba(40,30,64,.55)"},
  {id:"tide",name:"Silver tide",light:"#e7ebee",dark:"#78939f",lastMove:"rgba(255,208,130,.55)",selected:"rgba(255,208,130,.82)",hint:"rgba(16,42,52,.55)"},
  {id:"canyon",name:"Rose canyon",light:"#f6e6d3",dark:"#b77e83",lastMove:"rgba(255,217,135,.55)",selected:"rgba(255,217,135,.84)",hint:"rgba(77,35,48,.55)"},
];
export const DEFAULT_BOARD_THEME = BOARD_THEMES[0];
