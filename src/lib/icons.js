/* ==========================================================================
   Phosphor 风格统一线性 SVG 图标库（1.6px 统一描边，全站零 Emoji）
   遵循 ai-design-skills B6 + 前端重构方案图标规范
   ========================================================================== */

const PATHS = {
  'search': '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/>',
  'sparkles': '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 3v3M20.5 4.5h-3"/>',
  'compass': '<circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.4 13.4 8.5 15.5 10.6 10.6 15.5 8.5"/>',
  'map-pin': '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.5"/>',
  'map': '<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6"/><path d="M9 3v15M15 6v15"/>',
  'book-open': '<path d="M2.5 5.5h6.5a3 3 0 0 1 3 3v11a2.5 2.5 0 0 0-2.5-2.5h-7v-11.5z"/><path d="M21.5 5.5h-6.5a3 3 0 0 0-3 3v11a2.5 2.5 0 0 1 2.5-2.5h7v-11.5z"/>',
  'user': '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  'users': '<circle cx="9" cy="8" r="3.5"/><path d="M3 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14a4.5 4.5 0 0 1 4.5 4.5"/>',
  'shield-check': '<path d="M12 3l7.5 3v6c0 4.6-3.2 7.8-7.5 9-4.3-1.2-7.5-4.4-7.5-9V6L12 3z"/><path d="M8.8 12.2l2.1 2.1 4.4-4.6"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.2l2.3 2.3 4.7-4.8"/>',
  'warning': '<path d="M12 3.5L21 19.5H3L12 3.5z"/><path d="M12 10v4.2M12 17h.01"/>',
  'clock': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  'git-commit': '<circle cx="12" cy="12" r="3.5"/><path d="M3 12h5.5M15.5 12H21"/>',
  'flame': '<path d="M12 3c2.8 3.2 6 5.7 6 10a6 6 0 1 1-12 0c0-2.5 1.3-4.6 3-6.2-.1 1.6.6 2.8 1.8 3.2-.3-2.5.4-5 1.2-7z"/>',
  'chart-bar': '<path d="M4 20h16"/><rect x="6" y="11" width="3" height="6" rx="1"/><rect x="10.5" y="7" width="3" height="10" rx="1"/><rect x="15" y="4" width="3" height="13" rx="1"/>',
  'mic': '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  'camera': '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2l1.4-2h4.2l1.4 2h2A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5v-9z"/><circle cx="12" cy="13" r="3.5"/>',
  'file-pdf': '<path d="M6 3h8l5 5v13H6V3z"/><path d="M14 3v5h5"/><path d="M9 14h6M9 17.5h4"/>',
  'download': '<path d="M12 4v11M7.5 11.5L12 16l4.5-4.5M4 20h16"/>',
  'arrow-up-right': '<path d="M7 17L17 7M9 7h8v8"/>',
  'arrow-right': '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
  'arrow-up': '<path d="M12 19V5M6 11l6-6 6 6"/>',
  'arrows-left-right': '<path d="M4 8h16M16 4l4 4-4 4M20 16H4M8 12l-4 4 4 4"/>',
  'buildings': '<path d="M4 20h16M6 20V5h8v15M14 10h4v10M9 8h2M9 12h2M9 16h2"/>',
  'graduation-cap': '<polygon points="12 4 22 9 12 14 2 9 12 4"/><path d="M6 11v5.5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V11"/>',
  'medal': '<circle cx="12" cy="9" r="5"/><path d="M9 13.5L7.5 21 12 18.5 16.5 21 15 13.5"/>',
  'lifebuoy': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9"/>',
  'thumbs-up': '<path d="M7 11v9H4v-9h3zm0 0l3.6-7a1.8 1.8 0 0 1 3.3 1l-.8 4h5.2a2 2 0 0 1 1.9 2.5l-1.3 6A2 2 0 0 1 17 20H7"/>',
  'thumbs-down': '<path d="M7 13V4H4v9h3zm0 0l3.6 7a1.8 1.8 0 0 0 3.3-1l-.8-4h5.2a2 2 0 0 0 1.9-2.5l-1.3-6A2 2 0 0 0 17 4H7"/>',
  'flag': '<path d="M5 21V4h11l-2 4.5 2 4.5H5"/>',
  'trophy': '<path d="M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v5M8 20h8"/>',
  'star': '<polygon points="12 3.5 14.7 9 20.8 9.8 16.3 14 17.5 20 12 17 6.5 20 7.7 14 3.2 9.8 9.3 9 12 3.5"/>',
  'sliders': '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.2" fill="var(--bg-secondary)"/><circle cx="15" cy="17" r="2.2" fill="var(--bg-secondary)"/>',
  'link': '<path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 1 0-5.7-5.7L11.2 7"/><path d="M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.6-1.6"/>',
  'calendar': '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  'chat': '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8A2.5 2.5 0 0 1 17.5 17H9l-5 3.5v-14z"/>',
  'layers': '<polygon points="12 3 21 8 12 13 3 8 12 3"/><path d="M3 12.5L12 17.5l9-5M3 16.5L12 21.5l9-5"/>',
  'bolt': '<polygon points="13 2 4.5 13.5 11.5 13.5 11 22 19.5 10.5 12.5 10.5 13 2"/>',
  'fingerprint': '<path d="M12 10.5v4.5M8.5 11a3.5 3.5 0 0 1 7 0v3.5c0 2-.5 3.8-1.5 5.2M5.5 11.5a6.5 6.5 0 0 1 13 0v2c0 2.8-.6 4.8-1.8 6.5M8.8 16.5c-.2 1.2-.6 2.3-1.2 3.2"/>',
  'play': '<polygon points="7 5 19 12 7 19 7 5"/>',
  'pause': '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  'x': '<path d="M6 6l12 12M18 6L6 18"/>',
  'plus': '<path d="M12 5v14M5 12h14"/>',
  'refresh': '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.5M20 4.5v5h-5"/>',
  'sun-dim': '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
  'sun': '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
  'book': '<path d="M2.5 5.5h6.5a3 3 0 0 1 3 3v11a2.5 2.5 0 0 0-2.5-2.5h-7v-11.5z"/><path d="M21.5 5.5h-6.5a3 3 0 0 0-3 3v11a2.5 2.5 0 0 1 2.5-2.5h7v-11.5z"/>',
  'copy': '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  'table': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
  'moon': '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
  'chevron-right': '<path d="M9 6l6 6-6 6"/>',
  'chevron-down': '<path d="M6 9l6 6 6-6"/>',
  'crown': '<path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z"/>',
  'globe': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>',
  'check': '<path d="M5 12.5l4.5 4.5L19 7.5"/>',

  /* ---- 手机底栏专用：Apple SF Symbols 风格（搜索为圆头粗描边，其余为实心字形） ---- */
  'tab-search': '<g style="stroke-width:2.1"><circle cx="10.7" cy="10.7" r="6.6"/><path d="M15.7 15.7 20.2 20.2"/></g>',
  'tab-discover': '<g style="stroke-width:2"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6"/><path d="M9 3v15M15 6v15"/></g>',
  'tab-handbook': '<path fill="currentColor" stroke="none" d="M7.6 2.6H5.4A1.8 1.8 0 0 0 3.6 4.4v15.2c0 1 .8 1.8 1.8 1.8h2.2V2.6z"/><path fill="currentColor" stroke="none" d="M8.8 2.6h7.2a3 3 0 0 1 3 3v13c0 1.5-1.2 2.8-2.8 2.8H8.8V2.6z"/>',
  'tab-me': '<path fill="currentColor" stroke="none" d="M12 12.4c2.7 0 4.9-2.2 4.9-4.9S14.7 2.6 12 2.6 7.1 4.8 7.1 7.5s2.2 4.9 4.9 4.9zM12 14.1c-4.3 0-7.8 2.4-7.8 5.4 0 .6.5 1.1 1.1 1.1h13.4c.6 0 1.1-.5 1.1-1.1 0-3-3.5-5.4-7.8-5.4z"/>'
};

export function iconSvg(name, sizeClass = '') {
  const path = PATHS[name] || PATHS['bolt'];
  const cls = sizeClass ? `wc-icon ph-icon ${sizeClass}` : 'wc-icon ph-icon';
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;
}
