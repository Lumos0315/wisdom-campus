let loadedMod = null;
let modPromise = null;

async function ensureInspectorMod() {
  if (loadedMod) return loadedMod;
  if (!modPromise) {
    modPromise = import('./inspector-drawer.js')
      .then((mod) => {
        loadedMod = mod;
        return mod;
      })
      .catch((err) => {
        modPromise = null;
        throw err;
      });
  }
  return modPromise;
}

export async function openEvidenceInspector(row, opts) {
  const mod = await ensureInspectorMod();
  return mod.openEvidenceInspector(row, opts);
}

export function closeEvidenceInspector() {
  if (loadedMod?.closeEvidenceInspector) {
    loadedMod.closeEvidenceInspector();
    return;
  }
  if (typeof document !== 'undefined') {
    document.getElementById('wcInspectorBackdrop')?.remove();
  }
}
