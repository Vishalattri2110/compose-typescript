const BLOCKS = "html,body,address,article,aside,blockquote,dd,div,dl,dt,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6,header,hgroup,hr,legend,li,main,menu,nav,ol,p,pre,search,section,ul";

/** What browsers say about plain tags. The framework takes most of it back, and what it leaves has to look the same here. */
export const BROWSER_CSS =
  `${BLOCKS}{display:block}head,script,style,template,title,noscript,source,datalist,dialog:not([open]),[popover],[hidden]{display:none}` +
  "body{margin:8px}p,dl{margin:1em 0}blockquote,figure{margin:1em 40px}h1{font-size:2em;margin:.67em 0}h2{font-size:1.5em;margin:.83em 0}h3{font-size:1.17em;margin:1em 0}" +
  "h4{margin:1.33em 0}h5{font-size:.83em;margin:1.67em 0}h6{font-size:.67em;margin:2.33em 0}h1,h2,h3,h4,h5,h6,b,strong{font-weight:700}ul,ol,menu{margin:1em 0;padding-left:40px;list-style:disc}" +
  "i,em,cite,dfn,var,address{font-style:italic}u,ins{text-decoration:underline}s,del,strike{text-decoration:line-through}small{font-size:.8333em}" +
  "code,kbd,samp,pre{font-family:monospace}pre{white-space:pre;margin:1em 0}mark{background:#ff0;color:#000}a:any-link{color:light-dark(#0000ee,#9e9eff);text-decoration:underline}" +
  "hr{border:1px inset gray;margin:.5em auto;color:gray}svg,img{overflow:hidden}" +
  "button{display:inline-block;padding:1px 6px;border:2px outset light-dark(#000,#fff);background:light-dark(#efefef,#6b6b6b);color:light-dark(#000,#fff);text-align:center;font-size:13.333px;line-height:normal;letter-spacing:normal;white-space:normal;align-items:flex-start}" +
  "svg{fill:#000}";
