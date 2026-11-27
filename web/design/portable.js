// Embedded verbatim: standalone exports never depend on application assets.
export const portableStyles = `
*{box-sizing:border-box}
html{color:#302b26;background:#f7f3eb}
body{font:1rem/1.75 system-ui,sans-serif;margin:0 auto;padding:clamp(1rem,4vw,3rem);max-width:76rem;overflow-wrap:anywhere}
.reading{min-width:0;padding:1rem 0 3rem}
.reading+ .reading{border-top:1px solid #cfc3b2;padding-top:3rem}
header,.interpretation{max-width:46rem;margin-inline:auto}
h1{font:600 clamp(1.8rem,4vw,2.8rem)/1.2 Georgia,serif;margin:0 0 1rem;color:#342b24}
.metadata,.export-metadata{font-size:.85rem;color:#706457}
.cards{display:flex;flex-wrap:nowrap;gap:clamp(.65rem,1.5vw,1.2rem);overflow-x:auto;max-width:100%;padding:1.25rem 0;margin:1rem 0 2rem;align-items:flex-start}
figure{flex:1 0 6.75rem;min-width:6.75rem;max-width:10rem;margin:0;text-align:center}
.card-face{height:clamp(10rem,20vw,15rem);display:flex;align-items:center;justify-content:center;background:#eee7db;border:1px solid #d8cdbd;border-radius:.4rem;padding:.3rem}
img{display:block;width:100%;height:100%;object-fit:contain}
figcaption{font-size:.85rem;line-height:1.45;margin-top:.75rem}
.missing{font-size:.8rem;line-height:1.5;color:#706457;margin:.3rem}
.cards:focus-visible{outline:2px solid #8b6845;outline-offset:3px}
@media(min-width:60rem){.cards{justify-content:center}}
h2{font:600 1.15rem/1.4 Georgia,serif;color:#805d3d;border-bottom:1px solid #d8cdbd;padding-bottom:.6rem;margin:0 0 1.25rem}
.reading-body{white-space:pre-wrap}
.export-metadata{border-top:1px solid #cfc3b2;padding-top:1rem}
@media print{html{background:white;color:#111}body{max-width:none;padding:0;font-size:10pt}.cards{gap:.4rem;overflow:visible}figure{flex:1 1 0;min-width:0;break-inside:avoid}.card-face{height:9rem}header{break-after:avoid}.export-metadata{color:#444}}
`;
