// Run once a day by a Sprites automation: missed promises turn into holes even if nobody visits.
import { Drawer, dropStitches } from './aunt.mjs';
const d = new Drawer(process.env.AUNT_DATA ?? './data'); let n = 0;
for (const id of d.ids()) { const s = d.load(id), late = dropStitches(s); if (late.length) { d.save(id, s); n += late.length; } }
console.log(`${new Date().toISOString()} dropped ${n} stitches`);
