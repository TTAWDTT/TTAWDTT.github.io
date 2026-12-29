export function githubIcon(size = 18): string {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><path clip-rule="evenodd" d="M12.026 2c-5.509 0-9.974 4.465-9.974 9.974 0 4.406 2.857 8.145 6.821 9.465.499.09.679-.217.679-.481 0-.237-.008-.865-.011-1.696-2.775.602-3.361-1.338-3.361-1.338-.452-1.152-1.107-1.459-1.107-1.459-.905-.619.069-.605.069-.605 1.002.07 1.527 1.028 1.527 1.028.89 1.524 2.336 1.084 2.902.829.091-.645.351-1.085.635-1.334-2.214-.251-4.542-1.107-4.542-4.93 0-1.087.389-1.979 1.024-2.675-.101-.253-.446-1.268.099-2.64 0 0 .837-.269 2.742 1.021a9.582 9.582 0 0 1 2.496-.336 9.554 9.554 0 0 1 2.496.336c1.906-1.291 2.742-1.021 2.742-1.021.545 1.372.203 2.387.099 2.64.64.696 1.024 1.587 1.024 2.675 0 3.833-2.33 4.675-4.552 4.922.355.308.675.916.675 1.846 0 1.334-.012 2.41-.012 2.737 0 .267.178.577.687.479C19.146 20.115 22 16.379 22 11.974 22 6.465 17.535 2 12.026 2z" fill="currentColor" fill-rule="evenodd"/></svg>`;
}

export function mailIcon(size = 18): string {
  return `<svg aria-hidden="true" fill="none" width="${size}" height="${size}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><rect height="16" rx="2" width="20" x="2" y="4"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>`;
}

export function windIcon(size = 18): string {
  return `<svg aria-hidden="true" fill="none" width="${size}" height="${size}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><path d="M12.8 19.6A2 2 0 1 0 14 16H2"/><path d="M17.5 8a2.5 2.5 0 1 1 2 4H2"/><path d="M9.8 4.4A2 2 0 1 1 11 8H2"/></svg>`;
}

export function moonIcon(size = 17, className = ""): string {
  const cls = className ? ` class="${className}"` : "";

  return `<svg aria-hidden="true"${cls} fill="none" focusable="false" width="${size}" height="${size}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
}

export function sunIcon(size = 17, className = ""): string {
  const cls = className ? ` class="${className}"` : "";

  return `<svg aria-hidden="true"${cls} fill="none" focusable="false" width="${size}" height="${size}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
}

export function searchIcon(size = 15): string {
  return `<svg aria-hidden="true" fill="none" focusable="false" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="M11.5 21a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19ZM22 22l-2-2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/></svg>`;
}

export function arrowUpIcon(size = 15): string {
  return `<svg aria-hidden="true" fill="none" width="${size}" height="${size}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"/></svg>`;
}

export function menuIcon(size = 18, className = ""): string {
  const cls = className ? ` class="${className}"` : "";

  return `<svg aria-hidden="true"${cls} fill="none" width="${size}" height="${size}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`;
}

export function closeIcon(size = 18, className = ""): string {
  const cls = className ? ` class="${className}"` : "";

  return `<svg aria-hidden="true"${cls} fill="none" width="${size}" height="${size}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" viewBox="0 0 24 24"><path d="M6 18 18 6M6 6l12 12"/></svg>`;
}

export function tocListIcon(size = 15): string {
  return `<svg aria-hidden="true" fill="none" width="${size}" height="${size}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>`;
}

export function chevronLeftIcon(size = 20): string {
  return `<svg aria-hidden="true" fill="none" width="${size}" height="${size}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>`;
}

export function chevronRightIcon(size = 20): string {
  return `<svg aria-hidden="true" fill="none" width="${size}" height="${size}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>`;
}
