export async function loadCatalog() {
  async function load(file) {
    const response = await fetch(`./assets/${file}`);
    if (!response.ok) throw new Error(`${file} (HTTP ${response.status})`);
    return response.json();
  }
  const [data, art] = await Promise.all([load('levels.json'), load('art-index.json')]);
  return { data, art };
}

// The first five missions in each track form the released, tested slice.
export function playable(level) {
  return level.chapter === 1 && Number(level.level_id.split('-')[1]) <= 5;
}
