export async function loadCatalog() {
  async function load(file) {
    const response = await fetch(`./assets/${file}`);
    if (!response.ok) throw new Error(`${file} (HTTP ${response.status})`);
    return response.json();
  }
  const [data, art] = await Promise.all([load('levels.json'), load('art-index.json')]);
  return { data, art };
}

// A released level has an authored and validated three-round lesson.
export function playable(level) {
  return Boolean(level.battle_lesson);
}
