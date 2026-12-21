export async function openSchoolSwitcherDialog(onSelect) {
  const mod = await import('./school-switcher.js');
  return mod.openSchoolSwitcherDialog(onSelect);
}
