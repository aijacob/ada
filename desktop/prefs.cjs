// What ADA's window remembers between starts: hands-free, performance, the look, the ways you say
// her name. The window's own storage belongs to its web address, and that has a new port every
// start, so everything kept there was gone after a restart. This keeps it in a file instead.
const fs = require("node:fs");

const KEY = /^[A-Za-z][\w.-]{0,60}$/;
const MAX = 64 * 1024;

function openPrefs(file, delay = 300) {
  let values = {};
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    if (raw && typeof raw === "object" && !Array.isArray(raw)) for (const [k, v] of Object.entries(raw)) if (KEY.test(k) && typeof v === "string" && v.length <= MAX) values[k] = v;
  } catch {
    /* first start, or an unreadable file: begin empty */
  }
  let timer = null;
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    try {
      // written beside it and swapped in, so a crash can't leave half a file
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(values, null, 1));
      fs.renameSync(`${file}.tmp`, file);
    } catch {
      /* read-only disk: kept until ADA closes */
    }
  };
  return {
    all: () => ({ ...values }),
    set(k, v) {
      if (typeof k !== "string" || !KEY.test(k) || typeof v !== "string" || v.length > MAX) return false;
      if (Object.keys(values).length >= 200 && !(k in values)) return false;
      if (values[k] === v) return true;
      values[k] = v;
      timer ??= setTimeout(flush, delay);
      return true;
    },
    flush: () => timer && flush(),
  };
}

module.exports = { openPrefs };
