// Core: saving the world to one JSON file. Writes go to a temporary file first, so a crash never leaves half a save.
const fs = require('fs');
const path = require('path');

function Store(file, log) {
  log = log || (() => {});
  return {
    file,
    load() {
      if (!file) return null;
      try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch (e) {
        if (e.code !== 'ENOENT') log('could not read save: ' + e.message);
        try { return JSON.parse(fs.readFileSync(file + '.bak', 'utf8')); } catch (e2) { return null; }
      }
    },
    save(obj) {
      if (!file) return false;
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(obj));
        if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
        fs.renameSync(tmp, file);
        return true;
      } catch (e) { log('save failed: ' + e.message); return false; }
    }
  };
}

module.exports = { Store };
