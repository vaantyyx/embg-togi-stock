// Enregistrement et ouverture de fichiers, quel que soit l'environnement :
// - application Tauri (bureau / Android) : boîte « Enregistrer sous » native + écriture du fichier ;
// - navigateur : téléchargement classique.

export const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
export const isAndroid = () => /Android/i.test(navigator.userAgent);

/** Petit message de confirmation affiché par l'application (voir AppShell). */
export function toast(message, tone = "good") {
  window.dispatchEvent(new CustomEvent("togi:toast", { detail: { message, tone } }));
}

const FILTERS = { csv: "Tableur CSV", json: "Sauvegarde JSON" };

/**
 * Enregistre un fichier texte. Renvoie true si le fichier a été écrit,
 * false si l'utilisateur a annulé.
 */
export async function saveTextFile(filename, content, mime = "text/plain") {
  const ext = filename.split(".").pop().toLowerCase();
  if (isTauri()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeTextFile } = await import("@tauri-apps/plugin-fs");
    const path = await save({ defaultPath: filename, filters: [{ name: FILTERS[ext] || ext.toUpperCase(), extensions: [ext] }] });
    if (!path) return false;
    await writeTextFile(path, content);
    return true;
  }
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/** Choisit et lit un fichier texte. Renvoie son contenu, ou null si annulé. */
export async function openTextFile(ext = "json") {
  if (isTauri()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const { readTextFile } = await import("@tauri-apps/plugin-fs");
    const path = await open({ multiple: false, filters: [{ name: FILTERS[ext] || ext.toUpperCase(), extensions: [ext] }] });
    if (!path) return null;
    return readTextFile(typeof path === "string" ? path : path.path);
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ext === "json" ? "application/json,.json" : `.${ext}`;
    input.onchange = async () => resolve(input.files?.[0] ? await input.files[0].text() : null);
    input.click();
  });
}

/** Enregistre un CSV (séparateur « ; », compatible Excel français). */
export async function saveCSV(filename, rows) {
  const esc = (v) => {
    const s = v == null ? "" : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "\uFEFF" + rows.map((r) => r.map(esc).join(";")).join("\r\n");
  try {
    if (await saveTextFile(filename, csv, "text/csv")) toast(`Fichier enregistré : ${filename}`);
  } catch (e) {
    toast(`Export impossible : ${e?.message || e}`, "critical");
  }
}
