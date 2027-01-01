const paths = {
 search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM15 15l6 6',
 arrow:'M4 12h16m-7-7 7 7-7 7',
 external:'M6 18 18 6M6 6h12v12',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
 github:'M9 22v-3c-4 1-4-2-6-3m12 6v-3q0-2-1-2.5c5-.5 6-3 6-6q0-2-1.8-3.8.8-2 0-4-2 0-4 1.6-2.3-.6-4.6 0-2-1.6-4-1.6-.8 2 0 4Q4 8 4 10.5q0 5.5 6 6Q9 17 9 19',
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 books:'M3 4h4v16H3z M7 6h5v14H7z M14 5l4-1 4 15-4 1z M4 8h2 M8 16h3',
 book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3q-1 .5-1 2 M12 17h.01',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v6 M12 7h.01',
 moon:'M21 13A9 9 0 0 1 11 3a9.25 9.25 0 1 0 10 10Z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
 sliders:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h3m4 0h11 M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 x:'M6 6l12 12M18 6 6 18', plus:'M12 5v14M5 12h14',
 done:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M7 12l3 3 7-7',
 edit:'M4 16 17 3a3 3 0 0 1 4 4L8 20l-5 1z M15 5l4 4',
 sprout:'M12 21v-8Q12 5 21 5q0 8-9 8ZM12 16Q3 16 3 9q8 0 9 7ZM6 21h12',
 plant:'M12 21V9Q6 5 12 1q6 4 0 8ZM12 17q0-8 9-9 0 8-9 9Zm0 0q0-8-9-9 0 8 9 9ZM5 21h14',
 tree:'M12 21V10m0 6-4-4m4 2 4-5M7 21h10 M9 17a5 5 0 0 1-3-9 6 6 0 0 1 12 0 5 5 0 0 1-3 9',
 date:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM8 3v4m8-4v4M3 10h18',
 chevron:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',
 spark:'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6M19 16v4m-2-2h4',
 bookmark:'M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4z',
 brain:'M12 6a3.5 3.5 0 0 0-7 0Q2 8 3.5 11 0 14 4 17a4 4 0 0 0 8 1V6a3.5 3.5 0 0 1 7 0q3 2 1.5 5Q24 14 20 17a4 4 0 0 1-8 1M5 6q0 2 2 2m12-2q0 2-2 2M4 17q0-2 2-2m14 2q0-2-2-2M12 10q0 3-3 3m3-3q0 3 3 3',
 calculator:'M6 2h12q2 0 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2ZM8 6h8v3H8z M8 13h.1m4 0h.1m4 0h.1M8 17h.1m4 0h.1m4 0h.1',
 database:'M21 6a9 3 0 1 1-18 0 9 3 0 1 1 18 0M3 6v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0',
 trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'
};
paths.calendar=paths.date+'M9 15l2 2 4-4';
const icon=name=>'<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
