const paths={
 grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M2 21v-2a7 7 0 0 1 14 0v2m1-16a3.5 3.5 0 0 1 0 7m2 3a6 6 0 0 1 3 5"/>',
 wave:'<path d="M2 10v4m4-8v12m4-16v20m4-17v14m4-10v6m4-5v4"/>',
 mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-4 0h8"/>',
 headphones:'<path d="M3 14v-2a9 9 0 0 1 18 0v2"/><rect x="3" y="12" width="4" height="8" rx="2"/><rect x="17" y="12" width="4" height="8" rx="2"/>',
 flag:'<path d="M5 22V3m0 1c5-5 9 5 15 0v10c-6 5-11-4-15 0"/>',
 back:'<path d="m14 6-6 6 6 6"/>',right:'<path d="m9 5 7 7-7 7"/>',arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',up:'<path d="M5 19 19 5M7 5h12v12"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',play:'<path d="m8 5 11 7-11 7z" fill="currentColor" stroke-width="0"/>', stop:'<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke-width="0"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',list:'<path d="M9 6h12M9 12h12M9 18h12M3 6h1m-1 6h1m-1 6h1"/>',
 check:'<path d="m4 12 5 5L20 6"/>',shield:'<path d="m12 2 8 3v6c0 5-4 8-8 11-4-3-8-6-8-11V5z"/><path d="m8 12 3 3 5-6"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3"/>',book:'<path d="M4 3h13a2 2 0 0 1 2 2v15H6a2 2 0 0 1-2-2zM4 17h15m-11-9h7"/>',
 hub:'<circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10 6-4m-6 8 6 4"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',chevs:'<path d="m8 9 4-4 4 4m-8 6 4 4 4-4"/>',
 inbox:'<path d="m3 15 3-10h12l3 10v5H3z"/><path d="M3 15h5l2 3h4l2-3h5"/>',file:'<path d="M5 2h9l5 5v15H5zM14 2v6h5M8 12h8m-8 4h6"/>',
 msg:'<path d="M21 15a3 3 0 0 1-3 3H9l-6 4V5a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3z"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
 search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>', globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
 phone:'<path d="M6 3h4l1 5-3 2a16 16 0 0 0 6 6l2-3 5 1v4a3 3 0 0 1-3 3C10 21 3 14 3 6a3 3 0 0 1 3-3z"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 10v7m0-11v1"/>'
};
export const icon=(name,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]??''}</svg>`;
