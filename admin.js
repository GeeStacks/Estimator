(function () {
  "use strict";

  // ===========================================================================
  // Table definitions
  //   key         fields that identify a record (used to find duplicates)
  //   required    must not be empty
  //   options     shown as a dropdown
  //   money       price-like field (bulk edit can change it by a percentage)
  //   numericText stored as text but holds a price, e.g. "2950.00" or "NO PRICE"
  // ===========================================================================
  const AMOUNT = (key, label, extra) => ({ key, label, type: "number", money: true, w: 90, ...(extra || {}) });
  const NUM = (key, label, extra) => ({ key, label, type: "number", w: 80, ...(extra || {}) });
  const TXT = (key, label, extra) => ({ key, label, type: "text", w: 130, ...(extra || {}) });

  const SCHEMAS = {
    breakers: {
      label: "Breakers",
      hint: "Breaker catalog. The Builder uses the first row that matches brand, model, AT and poles, so each combination should appear only once.",
      key: ["brand", "model", "at", "poles", "kaic"],
      rowLabel: (r) => [r.brand, r.model, r.at + "A", r.poles + "P"].join(" "),
      fields: [
        TXT("brand", "Brand", { required: true, w: 100 }),
        TXT("model", "Model", { required: true, w: 130 }),
        NUM("at", "AT", { required: true, min: 0.0001, w: 70 }),
        NUM("poles", "Poles", { required: true, options: ["1", "2", "3", "4"], w: 70 }),
        { key: "price", label: "Price", type: "text", numericText: true, money: true, w: 100 },
        NUM("kaic", "KAIC", { w: 70 }),
        TXT("type", "Type", { required: true, options: ["MCB", "MCCB"], w: 80 }),
        NUM("frame", "Frame", { w: 80 }),
        NUM("width", "Width", { w: 70 }),
        NUM("height", "Height", { w: 70 }),
        NUM("depth", "Depth", { w: 70 }),
      ],
      blank: { brand: "", model: "", at: 0, poles: 1, price: "NO PRICE", kaic: 0, type: "MCB", frame: 0, width: 0, height: 0, depth: 0 },
    },
    mech_lugs: {
      label: "Mech lugs",
      hint: "Mechanical lugs per ampere trip. Used for the lug cost of MCCB branches and mains.",
      key: ["ampere_trip"],
      rowLabel: (r) => r.ampere_trip + "A " + r.mech_lugs_size,
      fields: [
        NUM("ampere_trip", "Ampere trip", { required: true, min: 0.0001 }),
        TXT("mech_lugs_size", "Size", { required: true }),
        NUM("sets", "Sets", { min: 1 }),
        AMOUNT("price", "Price", { min: 0 }),
        TXT("cat_no", "Cat. no."),
      ],
      blank: { ampere_trip: 0, mech_lugs_size: "", sets: 1, price: 0, cat_no: "" },
    },
    busbars: {
      label: "Busbars",
      hint: "Busbar material needed per breaker rating, and what it costs.",
      key: ["type", "at"],
      rowLabel: (r) => r.type + " " + r.at + "A",
      fields: [
        TXT("type", "Type", { required: true, options: ["MCB", "MCCB"], w: 80 }),
        NUM("at", "AT", { required: true, min: 0.0001 }),
        TXT("needed", "Busbar needed", { required: true, w: 380 }),
        AMOUNT("price", "Price", { min: 0 }),
      ],
      blank: { type: "MCCB", at: 0, needed: "", price: 0 },
    },
    assemblies_2p: {
      label: "2P assembly",
      hint: "Ready-made 2-pole branch assemblies by number of ways.",
      key: ["model", "ways"],
      rowLabel: (r) => r.model + " " + r.ways + " ways",
      fields: [
        TXT("model", "Model", { required: true }),
        NUM("ways", "Ways", { required: true, min: 1 }),
        AMOUNT("unit_cost", "Unit cost", { min: 0 }),
        AMOUNT("price", "Price", { min: 0 }),
      ],
      blank: { model: "", ways: 0, unit_cost: 0, price: 0 },
    },
    assemblies_3p: {
      label: "3P assembly",
      hint: "Ready-made 3-pole branch assemblies by number of ways.",
      key: ["model", "ways"],
      rowLabel: (r) => r.model + " " + r.ways + " ways",
      fields: [
        TXT("model", "Model", { required: true }),
        NUM("ways", "Ways", { required: true, min: 1 }),
        AMOUNT("unit_cost", "Unit cost", { min: 0 }),
        AMOUNT("price", "Price", { min: 0 }),
      ],
      blank: { model: "", ways: 0, unit_cost: 0, price: 0 },
    },
    constants: {
      label: "Constants",
      hint: "Fixed dimensions used by the box and busbar calculations (mm). Changing a name can break the calculation that reads it.",
      key: ["name"],
      rowLabel: (r) => r.name,
      fields: [
        TXT("name", "Name", { required: true, w: 240 }),
        NUM("value", "Value", { w: 120 }),
      ],
      blank: { name: "", value: 0 },
    },
    box_pricing: {
      label: "Box pricing",
      hint: "Fabrication rates per box type: material loss, laser, powder coating, labor and safety factor.",
      key: ["panel_type"],
      rowLabel: (r) => r.panel_type,
      fields: [
        TXT("panel_type", "Box type", { required: true, w: 130 }),
        NUM("material_loss_pct", "Material loss %", { min: 0, w: 110 }),
        TXT("laser_mode", "Laser mode", { options: ["rate", "flat"], w: 90 }),
        AMOUNT("laser_rate", "Laser rate (\u20B1/mm)", { min: 0, w: 120 }),
        AMOUNT("laser_flat", "Laser flat (\u20B1)", { min: 0, w: 110 }),
        TXT("powder_mode", "Powder mode", { options: ["rate", "flat"], w: 90 }),
        AMOUNT("powder_rate", "Powder rate (\u20B1/m\u00B2)", { min: 0, w: 130 }),
        AMOUNT("powder_flat", "Powder flat (\u20B1)", { min: 0, w: 110 }),
        TXT("labor_mode", "Labor mode", { options: ["perUnit", "perHour"], w: 100 }),
        AMOUNT("labor_rate_per_unit", "Labor per unit (\u20B1)", { min: 0, w: 130 }),
        NUM("labor_hours", "Labor hours", { min: 0, w: 100 }),
        AMOUNT("labor_rate_per_hour", "Labor per hour (\u20B1)", { min: 0, w: 130 }),
        AMOUNT("other_price", "Other (\u20B1)", { min: 0 }),
        NUM("safety_factor", "Safety factor (\u00D7)", { min: 0, w: 110 }),
      ],
      blank: {
        panel_type: "MDP", material_loss_pct: 20,
        laser_mode: "rate", laser_rate: 0.168, laser_flat: 0,
        powder_mode: "rate", powder_rate: 300, powder_flat: 0,
        labor_mode: "perUnit", labor_rate_per_unit: 150, labor_hours: 0, labor_rate_per_hour: 0,
        other_price: 0, safety_factor: 1.2,
      },
    },
    clearance: {
      label: "Clearance",
      hint: "Wire size, lug and bending clearance for each breaker rating. Drives the box size.",
      key: ["at"],
      rowLabel: (r) => r.at + "A",
      fields: [
        NUM("at", "AT", { required: true, min: 0.0001 }),
        TXT("wire_size", "Wire size", { w: 150 }),
        TXT("lug_size_label", "Lug size", { w: 200 }),
        NUM("bending_clearance_mm", "Bend clearance (mm)", { min: 0, w: 130 }),
        NUM("parallel_count", "Parallel count", { min: 1, w: 100 }),
        TXT("mgl_cat_no", "MGL cat. no."),
      ],
      blank: { at: 0, wire_size: "", lug_size_label: "", bending_clearance_mm: 0, parallel_count: 1, mgl_cat_no: "" },
    },
    lug_dimensions: {
      label: "Lug dimensions",
      hint: "Physical size of each lug catalog number (mm).",
      key: ["cat_no"],
      rowLabel: (r) => r.cat_no,
      fields: [
        TXT("cat_no", "Cat. no.", { required: true }),
        TXT("relative_mmsq_size", "Relative MMSQ size", { w: 140 }),
        TXT("wire_range", "Wire range", { w: 140 }),
        TXT("bolt_size_in", "Bolt size", { w: 90 }),
        NUM("metric_bolt_mm", "Metric bolt (mm)", { w: 110 }),
        NUM("L", "L (mm)", { min: 0 }),
        NUM("W", "W (mm)", { min: 0 }),
        NUM("G", "G (mm)", { min: 0 }),
        NUM("H", "H (mm)", { min: 0 }),
        NUM("F", "F (mm)", { min: 0 }),
        NUM("std_pkg", "Std. pkg", { min: 0 }),
      ],
      blank: { cat_no: "", relative_mmsq_size: "", wire_range: "", bolt_size_in: "", metric_bolt_mm: 0, L: 0, W: 0, G: 0, H: 0, F: 0, std_pkg: 0 },
    },
    grounding_busbars: {
      label: "Grounding busbars",
      hint: "Grounding busbar cost by number of branches.",
      key: ["branches"],
      rowLabel: (r) => r.branches + " branches",
      fields: [
        NUM("branches", "Branches", { required: true, min: 1 }),
        AMOUNT("cost", "Cost", { min: 0 }),
      ],
      blank: { branches: 0, cost: 0 },
    },
    ats_mts: {
      label: "ATS/MTS",
      hint: "Bend lengths and equipment prices for ATS and MTS panels by AT range and pole count.",
      key: ["min", "max", "pole"],
      rowLabel: (r) => r.min + "\u2013" + r.max + "A " + r.pole + "P",
      fields: [
        NUM("min", "AT min", { required: true, min: 0 }),
        NUM("max", "AT max", { required: true, min: 0 }),
        NUM("pole", "Pole", { required: true, options: ["2", "3"], w: 70 }),
        NUM("bend_1st", "1st Bend", { min: 0 }),
        NUM("bend_2nd", "2nd Bend", { min: 0 }),
        NUM("bend_hor", "Hor. Bend", { min: 0 }),
        NUM("bend_3rd", "3rd Bend", { min: 0 }),
        NUM("bend_4th", "4th Bend", { min: 0 }),
        NUM("total_length_mm", "Total Length (mm)", { min: 0, w: 120 }),
        AMOUNT("motor", "Motor", { min: 0 }),
        AMOUNT("controller", "Controller", { min: 0 }),
        AMOUNT("accessories", "Accessories", { min: 0 }),
      ],
      blank: {
        min: 0, max: 0, pole: 3, bend_1st: 0, bend_2nd: 0, bend_hor: 0, bend_3rd: 0, bend_4th: 0,
        total_length_mm: 0, motor: 0, controller: 0, accessories: 0,
      },
    },
  };

  const TABLE_ORDER = [
    "breakers", "mech_lugs", "busbars", "assemblies_2p", "assemblies_3p", "constants",
    "box_pricing", "clearance", "lug_dimensions", "ats_mts", "grounding_busbars",
  ];

  // ===========================================================================
  // Small helpers
  // ===========================================================================
  function num(v) {
    if (v === null || v === undefined) return NaN;
    const t = String(v).trim();
    return t === "" ? NaN : Number(t);
  }

  function display(v) {
    return v === null || v === undefined ? "" : String(v);
  }

  function labelOf(name, row) {
    try { return SCHEMAS[name].rowLabel(row); } catch (e) { return "row " + row.id; }
  }

  // Validates and normalises one value typed by the person.
  // Returns { ok: true, value } or { ok: false, error }.
  function normalizeValue(field, raw) {
    const text = raw === null || raw === undefined ? "" : String(raw).trim();
    if (field.numericText) {
      if (/^no\s*price$/i.test(text)) return { ok: true, value: "NO PRICE" };
      const n = num(text);
      if (!Number.isFinite(n)) return { ok: false, error: "Enter a price, or NO PRICE" };
      if (n < 0) return { ok: false, error: "Can't be negative" };
      return { ok: true, value: n.toFixed(2) };
    }
    if (field.type === "number") {
      const n = num(text);
      if (!Number.isFinite(n)) return { ok: false, error: text === "" ? "Enter a number" : "Must be a number" };
      if (field.min !== undefined && n < field.min) {
        return { ok: false, error: field.min > 0 && field.min < 1 ? "Must be greater than 0" : "Must be at least " + field.min };
      }
      return { ok: true, value: n };
    }
    if (field.required && text === "") return { ok: false, error: "Required" };
    if (field.options && text !== "" && !field.options.includes(text)) {
      return { ok: false, error: "Choose one of: " + field.options.join(", ") };
    }
    return { ok: true, value: text };
  }

  function keyOf(schema, row) {
    return schema.key.map((k) => String(row[k] === undefined || row[k] === null ? "" : row[k]).trim().toLowerCase()).join("|");
  }

  function keyLabels(schema) {
    return schema.key.map((k) => schema.fields.find((f) => f.key === k).label).join(" / ");
  }

  function isEmpty(v) {
    return v === null || v === undefined || String(v).trim() === "";
  }

  // ===========================================================================
  // Data checks. Returns [{ id, level: "error" | "warn" | "info", msg, field }]
  //   error = will break or change a quote, warn = looks wrong, info = coverage gap
  // `tables` is a map of table name -> rows so the same checks can run on
  // the live data or on a file that is about to be imported.
  // ===========================================================================
  function checkTable(name, rows, tables) {
    const schema = SCHEMAS[name];
    const out = [];
    const add = (row, level, msg, field) => out.push({ id: row.id, level, msg, field: field || null });
    const T = (n) => tables[n] || [];

    // Duplicates
    const groups = new Map();
    rows.forEach((r) => {
      const k = keyOf(schema, r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    });
    groups.forEach((g) => {
      if (g.length < 2) return;
      g.forEach((r) => {
        let msg = "Duplicate: " + (g.length - 1) + " other row" + (g.length > 2 ? "s" : "") + " with the same " + keyLabels(schema);
        if (name === "breakers") msg += " (prices " + g.map((x) => x.price).join(" / ") + ", the Builder uses the first)";
        else if (schema.fields.some((f) => f.key === "price")) msg += " (prices " + g.map((x) => x.price).join(" / ") + ")";
        add(r, "error", msg);
      });
    });

    rows.forEach((r) => {
      schema.fields.forEach((f) => {
        const v = r[f.key];
        if (typeof v === "string" && v !== v.trim()) add(r, "warn", f.label + " has extra spaces", f.key);
        if (f.required && isEmpty(v)) add(r, "warn", f.label + " is empty", f.key);
        if (f.type === "number" && !isEmpty(v) && !Number.isFinite(num(v))) add(r, "error", f.label + " is not a number", f.key);
        if (f.options && !isEmpty(v) && !f.options.includes(String(v).trim())) add(r, "error", f.label + " must be one of " + f.options.join(", "), f.key);
      });
    });

    if (name === "breakers") {
      const lugAts = new Set(T("mech_lugs").map((r) => num(r.ampere_trip)));
      const busKeys = new Set(T("busbars").map((r) => r.type + "|" + num(r.at)));
      const seenCoverage = new Set();
      rows.forEach((r) => {
        const p = num(r.price);
        if (!Number.isFinite(p) || p <= 0) add(r, "warn", "No price set", "price");
        if (num(r.frame) > 0 && num(r.at) > num(r.frame)) add(r, "error", "AT (" + r.at + ") is higher than the frame (" + r.frame + ")", "frame");
        if (!(num(r.width) > 0 && num(r.height) > 0 && num(r.depth) > 0)) add(r, "warn", "Missing width, height or depth", "width");
        const at = num(r.at);
        if (r.type === "MCCB") {
          if (!lugAts.has(at) && !seenCoverage.has("lug" + at)) { seenCoverage.add("lug" + at); add(r, "info", "No mech lug row for " + r.at + "A"); }
          if (!busKeys.has("MCCB|" + at) && !seenCoverage.has("bus" + at)) { seenCoverage.add("bus" + at); add(r, "info", "No MCCB busbar row for " + r.at + "A"); }
        }
      });
      // A bigger breaker should not cost less than a smaller one of the same family.
      const fam = new Map();
      rows.forEach((r) => {
        const k = [r.brand, r.model, r.poles, r.kaic].join("|");
        if (!fam.has(k)) fam.set(k, []);
        fam.get(k).push(r);
      });
      fam.forEach((g) => {
        const sorted = g.filter((r) => Number.isFinite(num(r.price)) && num(r.price) > 0).sort((a, b) => num(a.at) - num(b.at));
        let prev = null;
        sorted.forEach((r) => {
          if (prev && num(r.at) > num(prev.at) && num(r.price) < num(prev.price)) {
            add(r, "warn", "Cheaper than the " + prev.at + "A (" + prev.price + " vs " + r.price + ")", "price");
          }
          prev = r;
        });
      });
    }

    if (name === "busbars") {
      rows.forEach((r) => {
        if (!isEmpty(r.needed) && !/^\d+(\.\d+)?MM\*\d+(\.\d+)?MM\*\d+(\.\d+)?MM( - \d+ PCS)?$/.test(String(r.needed).trim())) {
          add(r, "warn", "Use the format 6MM*30MM*6000MM (thickness*width*length, add \" - 2 PCS\" for doubles)", "needed");
        }
      });
    }

    if (name === "mech_lugs") {
      rows.forEach((r) => {
        if (!isEmpty(r.mech_lugs_size) && !/^\d+MMSQ$/.test(String(r.mech_lugs_size).trim())) {
          add(r, "warn", "Write the lug size in MMSQ, e.g. 200MMSQ", "mech_lugs_size");
        }
      });
      const cats = new Set(T("lug_dimensions").map((r) => r.cat_no));
      rows.forEach((r) => {
        if (!isEmpty(r.cat_no) && !cats.has(r.cat_no)) add(r, "warn", "Cat. no. " + r.cat_no + " is not in Lug dimensions", "cat_no");
      });
    }

    if (name === "clearance") {
      rows.forEach((r) => ["wire_size", "lug_size_label"].forEach((k) => {
        if (/mm\s*(\u00b2|2\b)/i.test(display(r[k]))) add(r, "warn", "Write sizes in MMSQ (e.g. 35MMSQ), not mm\u00b2", k);
      }));
      const cats = new Set(T("lug_dimensions").map((r) => r.cat_no));
      rows.forEach((r) => {
        if (!isEmpty(r.mgl_cat_no) && !cats.has(r.mgl_cat_no)) add(r, "warn", "MGL cat. no. " + r.mgl_cat_no + " is not in Lug dimensions", "mgl_cat_no");
      });
    }

    if (name === "ats_mts") {
      rows.forEach((r) => {
        if (num(r.min) > num(r.max)) add(r, "error", "AT min is higher than AT max", "min");
        if (!(num(r.total_length_mm) > 0)) add(r, "warn", "Total length is 0", "total_length_mm");
      });
      rows.forEach((a, i) => rows.forEach((b, j) => {
        if (j <= i || String(a.pole) !== String(b.pole)) return;
        if (num(a.min) <= num(b.max) && num(b.min) <= num(a.max) && !(num(a.min) === num(b.min) && num(a.max) === num(b.max))) {
          add(a, "warn", "AT range overlaps " + labelOf(name, b));
          add(b, "warn", "AT range overlaps " + labelOf(name, a));
        }
      }));
    }

    if (name === "box_pricing") {
      rows.forEach((r) => {
        if (num(r.material_loss_pct) > 100) add(r, "warn", "Material loss is over 100%", "material_loss_pct");
        if (num(r.safety_factor) > 0 && num(r.safety_factor) < 1) add(r, "warn", "Safety factor is below 1, which lowers the price", "safety_factor");
      });
    }

    return out;
  }

  function summarize(issues) {
    const s = { error: 0, warn: 0, info: 0 };
    issues.forEach((i) => { s[i.level] += 1; });
    return s;
  }

  const LEVEL_RANK = { error: 0, warn: 1, info: 2 };
  function worstLevel(list) {
    return list.reduce((w, i) => (LEVEL_RANK[i.level] < LEVEL_RANK[w] ? i.level : w), "info");
  }

  // ===========================================================================
  // DOM + state
  // ===========================================================================
  const root = document.getElementById("admin-app");

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (v === undefined || v === null || v === false) return;
        if (k === "class") node.className = v;
        else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
        else if (k.startsWith(".")) node[k.slice(1)] = v;
        else node.setAttribute(k, v === true ? "" : v);
      });
    }
    (children || []).forEach((c) => {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
    });
    return node;
  }

  let activeTable = "breakers";
  let filterText = "";
  let filterField = "all";
  let valueFilters = {};
  let sortKey = "";
  let sortDirection = "asc";
  let selected = new Set();
  let lastClickedId = null;
  let showChecks = false;
  let checkLevels = { error: true, warn: true, info: false };
  let highlightId = null;
  let editing = (() => {
    try { return window.localStorage.getItem("admin_editing") !== "0"; } catch (e) { return true; }
  })();

  const undoStack = [];
  const redoStack = [];
  const MAX_HISTORY = 100;

  function refreshBuilder(table, force) {
    if (force || table === "box_pricing") {
      if (window.refreshBoxPricingDefaults) {
        window.refreshBoxPricingDefaults();
        return;
      }
    }
    if (window.renderBuilder) window.renderBuilder();
  }

  function snapshot(name) {
    return DBops.getTable(name).map((r) => ({ ...r }));
  }

  // Runs a change to the active table and records it so it can be undone.
  async function mutate(label, fn) {
    const table = activeTable;
    const before = snapshot(table);
    const result = await fn();
    undoStack.push({ table, label, before, after: snapshot(table) });
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0;
    refreshBuilder(table);
    return result;
  }

  function pruneSelection() {
    const ids = new Set(DBops.getTable(activeTable).map((r) => r.id));
    selected = new Set(Array.from(selected).filter((id) => ids.has(id)));
  }

  async function stepHistory(direction) {
    const from = direction === "undo" ? undoStack : redoStack;
    const to = direction === "undo" ? redoStack : undoStack;
    const entry = from.pop();
    if (!entry) {
      toast(direction === "undo" ? "Nothing to undo" : "Nothing to redo");
      return;
    }
    if (typeof DBops.setTable !== "function") {
      from.push(entry);
      toast("Undo needs the updated db.js file.", { kind: "error" });
      return;
    }
    await DBops.setTable(entry.table, direction === "undo" ? entry.before : entry.after);
    to.push(entry);
    if (entry.table !== activeTable) goToTable(entry.table, true);
    pruneSelection();
    refreshBuilder(entry.table);
    render();
    toast((direction === "undo" ? "Undid: " : "Redid: ") + entry.label, {
      action: { label: direction === "undo" ? "Redo" : "Undo", run: () => stepHistory(direction === "undo" ? "redo" : "undo") },
    });
  }

  // ===========================================================================
  // Toast
  // ===========================================================================
  let toastTimer = null;
  function toast(message, opts) {
    opts = opts || {};
    let box = document.getElementById("adm-toast");
    if (!box) {
      box = el("div", { id: "adm-toast", class: "adm-toast", role: "status", "aria-live": "polite" });
      document.body.appendChild(box);
    }
    box.innerHTML = "";
    box.className = "adm-toast show" + (opts.kind === "error" ? " error" : "");
    box.appendChild(el("span", {}, [message]));
    if (opts.action) {
      box.appendChild(el("button", {
        type: "button",
        class: "adm-toast-btn",
        onclick: () => { box.className = "adm-toast"; opts.action.run(); },
      }, [opts.action.label]));
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.className = "adm-toast"; }, opts.ms || (opts.action ? 8000 : 4000));
  }

  // ===========================================================================
  // Modal
  // ===========================================================================
  const modalStack = [];

  function openModal(title, build, opts) {
    opts = opts || {};
    const overlay = el("div", { class: "adm-overlay" });
    const dialog = el("div", { class: "adm-dialog" + (opts.wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title });
    const handle = {
      close() {
        if (!overlay.parentNode) return;
        overlay.remove();
        const i = modalStack.indexOf(handle);
        if (i >= 0) modalStack.splice(i, 1);
        if (opts.onClose) opts.onClose();
      },
    };
    const built = build(handle.close);
    dialog.appendChild(el("div", { class: "adm-dialog-head" }, [
      el("h2", {}, [title]),
      el("button", { type: "button", class: "adm-icon-btn", "aria-label": "Close", onclick: handle.close }, ["\u2715"]),
    ]));
    dialog.appendChild(el("div", { class: "adm-dialog-body" }, [built.body]));
    dialog.appendChild(el("div", { class: "adm-dialog-foot" }, built.footer));
    overlay.appendChild(dialog);
    overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) handle.close(); });
    document.body.appendChild(overlay);
    modalStack.push(handle);
    setTimeout(() => {
      const first = dialog.querySelector("[data-autofocus], input:not([type=checkbox]):not([disabled]), select:not([disabled])");
      if (first) first.focus();
    }, 0);
    return handle;
  }

  function confirmDialog(opts) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
      openModal(opts.title, (close) => ({
        body: el("p", { class: "adm-dialog-text" }, [opts.message]),
        footer: [
          el("button", { type: "button", class: "adm-btn", onclick: () => { finish(false); close(); } }, ["Cancel"]),
          el("button", {
            type: "button",
            class: "adm-btn " + (opts.danger ? "danger" : "primary"),
            "data-autofocus": "1",
            onclick: () => { finish(true); close(); },
          }, [opts.confirmLabel || "Confirm"]),
        ],
      }), { onClose: () => finish(false) });
    });
  }

  // ===========================================================================
  // Downloads
  // ===========================================================================
  function download(text, filename, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function csvCell(v) {
    const s = display(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function exportCSV(name) {
    const schema = SCHEMAS[name];
    const lines = [schema.fields.map((f) => csvCell(f.key)).join(",")];
    DBops.getTable(name).forEach((r) => lines.push(schema.fields.map((f) => csvCell(r[f.key])).join(",")));
    download("\uFEFF" + lines.join("\r\n"), name + "-" + today() + ".csv", "text/csv");
  }

  // ===========================================================================
  // Add / duplicate / edit record dialog
  // ===========================================================================
  function openRecordDialog(mode, sourceRow) {
    const name = activeTable;
    const schema = SCHEMAS[name];
    const editingId = mode === "edit" ? sourceRow.id : null;
    const controls = {};
    const messages = {};
    const touched = new Set();
    let dupBox;
    let summary;
    let submitBtn;
    let anotherBtn;

    function initial(f) {
      if (mode !== "add") return display(sourceRow[f.key]);
      if (f.numericText) return "";
      const b = schema.blank[f.key];
      if (f.type === "number" && f.required && Number(b) === 0) return "";
      return display(b);
    }

    const title = (mode === "edit" ? "Edit record" : mode === "duplicate" ? "Duplicate record" : "Add record") + " \u2014 " + schema.label;

    function validate(showAll) {
      let ok = true;
      const values = {};
      const bad = [];
      schema.fields.forEach((f) => {
        const res = normalizeValue(f, controls[f.key].value);
        const show = showAll || touched.has(f.key);
        if (res.ok) {
          values[f.key] = res.value;
          messages[f.key].textContent = "";
          controls[f.key].classList.remove("invalid");
        } else {
          ok = false;
          bad.push(f.label);
          messages[f.key].textContent = show ? res.error : "";
          controls[f.key].classList.toggle("invalid", show);
        }
      });
      dupBox.innerHTML = "";
      if (ok) {
        const k = keyOf(schema, values);
        const dup = DBops.getTable(name).find((r) => r.id !== editingId && keyOf(schema, r) === k);
        if (dup) {
          ok = false;
          dupBox.appendChild(el("span", {}, [
            "A record with the same " + keyLabels(schema) + " already exists (" + labelOf(name, dup) +
            (dup.price !== undefined ? ", price " + dup.price : "") + "). Change one of those values, or edit the existing record. ",
          ]));
          dupBox.appendChild(el("button", {
            type: "button",
            class: "adm-link",
            onclick: () => { modalHandle.close(); showRow(dup.id); },
          }, ["Show it"]));
        }
      }
      summary.textContent = ok ? "" : bad.length ? "Still needed: " + bad.join(", ") : "";
      submitBtn.disabled = !ok;
      if (anotherBtn) anotherBtn.disabled = !ok;
      return ok ? values : null;
    }

    async function submit(another) {
      const values = validate(true);
      if (!values) return;
      if (mode === "edit") {
        const patch = {};
        schema.fields.forEach((f) => {
          if (String(values[f.key]) !== display(sourceRow[f.key])) patch[f.key] = values[f.key];
        });
        if (Object.keys(patch).length) {
          await mutate("Edit " + labelOf(name, sourceRow), () => DBops.updateRow(name, editingId, patch));
          toast("Saved changes to " + labelOf(name, { ...sourceRow, ...patch }));
        }
        modalHandle.close();
        render();
        return;
      }
      const created = await mutate("Add " + labelOf(name, values), () => DBops.addRow(name, values));
      if (another) {
        toast("Added " + labelOf(name, values) + ". Change the details to add another.");
        render();
        validate(false);
        const first = controls[schema.key[0]];
        if (first) { first.focus(); if (first.select) first.select(); }
      } else {
        modalHandle.close();
        toast("Added " + labelOf(name, values), { action: { label: "Undo", run: () => stepHistory("undo") } });
        showRow(created.id);
      }
    }

    const modalHandle = openModal(title, (close) => {
      const grid = el("div", { class: "adm-form" + (schema.fields.length > 8 ? " cols" : "") });
      schema.fields.forEach((f) => {
        const id = "adm-f-" + f.key;
        let control;
        const value = initial(f);
        if (f.options) {
          const opts = f.options.slice();
          if (value !== "" && !opts.includes(value)) opts.unshift(value);
          control = el("select", { id }, (f.required ? [] : [el("option", { value: "" }, [""])]).concat(opts.map((o) => el("option", { value: o }, [o]))));
          control.value = value;
        } else {
          control = el("input", {
            id,
            type: "text",
            autocomplete: "off",
            inputmode: f.type === "number" || f.numericText ? "decimal" : null,
            ".value": value,
          });
        }
        control.addEventListener("input", () => { touched.add(f.key); validate(false); });
        control.addEventListener("change", () => { touched.add(f.key); validate(false); });
        control.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && control.tagName !== "SELECT") { e.preventDefault(); submit(false); }
        });
        controls[f.key] = control;
        messages[f.key] = el("div", { class: "adm-field-msg" });
        grid.appendChild(el("div", { class: "adm-field" }, [
          el("label", { for: id }, [f.label + (f.required ? " *" : "")]),
          control,
          messages[f.key],
        ]));
      });
      dupBox = el("div", { class: "adm-dup" });
      summary = el("div", { class: "adm-foot-note" });
      submitBtn = el("button", { type: "button", class: "adm-btn primary", onclick: () => submit(false) }, [mode === "edit" ? "Save changes" : "Add record"]);
      const foot = [summary, el("span", { class: "grow" }), el("button", { type: "button", class: "adm-btn", onclick: close }, ["Cancel"])];
      if (mode !== "edit") {
        anotherBtn = el("button", { type: "button", class: "adm-btn", onclick: () => submit(true) }, ["Add & add another"]);
        foot.push(anotherBtn);
      }
      foot.push(submitBtn);
      const body = el("div", {}, [dupBox, grid]);
      setTimeout(() => validate(false), 0);
      return { body, footer: foot };
    }, { wide: schema.fields.length > 8 });
  }

  // ===========================================================================
  // Bulk edit dialog
  // ===========================================================================
  function openBulkDialog(targetRows) {
    const name = activeTable;
    const schema = SCHEMAS[name];
    if (!targetRows.length) { toast("There are no rows to edit."); return; }
    const scopeText = selected.size
      ? targetRows.length + " selected row" + (targetRows.length === 1 ? "" : "s")
      : "all " + targetRows.length + " row" + (targetRows.length === 1 ? "" : "s") + " currently shown";

    let applyBtn;
    let preview;
    let plan = { changes: [], unchanged: 0, skipped: [], error: "" };

    const fieldSelect = el("select", { id: "adm-bulk-field" }, schema.fields.map((f) => el("option", { value: f.key }, [f.label])));
    fieldSelect.value = (schema.fields.find((f) => f.money) || schema.fields[0]).key;
    const opSelect = el("select", { id: "adm-bulk-op" });
    const valueBox = el("div", { class: "adm-bulk-values" });

    function currentField() { return schema.fields.find((f) => f.key === fieldSelect.value); }
    function isNumeric(f) { return f.type === "number" || f.numericText; }

    function rebuildOps() {
      const f = currentField();
      const ops = isNumeric(f)
        ? [["set", "Set to\u2026"]].concat(f.money ? [["pct_up", "Increase by %"], ["pct_down", "Decrease by %"]] : []).concat([["add", "Add or subtract an amount"]])
        : [["set", "Set to\u2026"], ["replace", "Find and replace text"]];
      opSelect.innerHTML = "";
      ops.forEach(([v, l]) => opSelect.appendChild(el("option", { value: v }, [l])));
      rebuildValues();
    }

    let valueInput;
    let findInput;
    let replaceInput;
    function rebuildValues() {
      const f = currentField();
      const op = opSelect.value;
      valueBox.innerHTML = "";
      valueInput = findInput = replaceInput = null;
      if (op === "replace") {
        findInput = el("input", { type: "text", placeholder: "Find", "aria-label": "Find" });
        replaceInput = el("input", { type: "text", placeholder: "Replace with", "aria-label": "Replace with" });
        [findInput, replaceInput].forEach((i) => i.addEventListener("input", recompute));
        valueBox.appendChild(findInput);
        valueBox.appendChild(replaceInput);
      } else if (op === "set" && f.options) {
        valueInput = el("select", { "aria-label": "New value" }, f.options.map((o) => el("option", { value: o }, [o])));
        valueInput.addEventListener("change", recompute);
        valueBox.appendChild(valueInput);
      } else {
        const placeholder = op === "pct_up" || op === "pct_down" ? "Percent, e.g. 5" : op === "add" ? "Amount, e.g. -50" : "New value";
        valueInput = el("input", { type: "text", inputmode: isNumeric(f) ? "decimal" : null, placeholder, "aria-label": "Value", autocomplete: "off" });
        valueInput.addEventListener("input", recompute);
        valueBox.appendChild(valueInput);
      }
      recompute();
    }

    function recompute() {
      const f = currentField();
      const op = opSelect.value;
      plan = { changes: [], unchanged: 0, skipped: [], error: "" };
      let amount = NaN;
      let setValue;
      if (op === "set") {
        const res = normalizeValue(f, valueInput ? valueInput.value : "");
        if (!res.ok) plan.error = valueInput && valueInput.value.trim() === "" ? "" : res.error;
        else setValue = res.value;
        if (!res.ok && !plan.error) plan.error = "Enter the new value";
      } else if (op === "replace") {
        if (!findInput.value) plan.error = "Enter the text to find";
      } else {
        amount = num(valueInput ? valueInput.value : "");
        if (!Number.isFinite(amount)) plan.error = "Enter a number";
      }
      if (!plan.error) {
        targetRows.forEach((row) => {
          const cur = row[f.key];
          let next;
          if (op === "set") next = setValue;
          else if (op === "replace") {
            const res = normalizeValue(f, display(cur).split(findInput.value).join(replaceInput.value));
            if (!res.ok) { plan.skipped.push(labelOf(name, row) + ": " + res.error); return; }
            next = res.value;
          } else {
            const base = num(cur);
            if (!Number.isFinite(base)) { plan.skipped.push(labelOf(name, row) + ": no number to change"); return; }
            let v = op === "pct_up" ? base * (1 + amount / 100) : op === "pct_down" ? base * (1 - amount / 100) : base + amount;
            v = f.money || f.numericText ? Math.round(v * 100) / 100 : Math.round(v * 10000) / 10000;
            const res = normalizeValue(f, v);
            if (!res.ok) { plan.skipped.push(labelOf(name, row) + ": " + res.error.toLowerCase()); return; }
            next = res.value;
          }
          if (String(next) === display(cur)) plan.unchanged += 1;
          else plan.changes.push({ row, from: cur, to: next });
        });
      }
      preview.innerHTML = "";
      if (plan.error) {
        preview.appendChild(el("div", { class: "adm-muted" }, [plan.error]));
      } else {
        preview.appendChild(el("div", { class: "adm-preview-count" }, [
          plan.changes.length + " row" + (plan.changes.length === 1 ? "" : "s") + " will change" +
          (plan.unchanged ? ", " + plan.unchanged + " already match" : "") +
          (plan.skipped.length ? ", " + plan.skipped.length + " skipped" : ""),
        ]));
        plan.changes.slice(0, 6).forEach((c) => preview.appendChild(el("div", { class: "adm-preview-row" }, [
          el("span", {}, [labelOf(name, c.row)]),
          el("span", { class: "mono" }, [display(c.from) + "  \u2192  " + display(c.to)]),
        ])));
        if (plan.changes.length > 6) preview.appendChild(el("div", { class: "adm-muted" }, ["\u2026and " + (plan.changes.length - 6) + " more"]));
        if (plan.skipped.length) preview.appendChild(el("div", { class: "adm-muted" }, ["Skipped: " + plan.skipped.slice(0, 3).join("; ") + (plan.skipped.length > 3 ? "\u2026" : "")]));
      }
      if (applyBtn) applyBtn.disabled = !!plan.error || plan.changes.length === 0;
    }

    openModal("Bulk edit \u2014 " + schema.label, (close) => {
      preview = el("div", { class: "adm-preview" });
      applyBtn = el("button", {
        type: "button",
        class: "adm-btn primary",
        onclick: async () => {
          const f = currentField();
          const byId = new Map(plan.changes.map((c) => [c.row.id, c.to]));
          const count = byId.size;
          await mutate("Bulk edit " + f.label + " (" + count + " rows)", () =>
            DBops.setTable(name, DBops.getTable(name).map((r) => (byId.has(r.id) ? { ...r, [f.key]: byId.get(r.id) } : { ...r })))
          );
          close();
          render();
          toast("Updated " + f.label + " on " + count + " row" + (count === 1 ? "" : "s"), { action: { label: "Undo", run: () => stepHistory("undo") } });
        },
      }, ["Apply changes"]);
      fieldSelect.addEventListener("change", rebuildOps);
      opSelect.addEventListener("change", rebuildValues);
      const body = el("div", { class: "adm-bulk" }, [
        el("p", { class: "adm-dialog-text" }, ["Changes " + scopeText + ". You can undo it afterwards."]),
        el("div", { class: "adm-field" }, [el("label", { for: "adm-bulk-field" }, ["Column"]), fieldSelect]),
        el("div", { class: "adm-field" }, [el("label", { for: "adm-bulk-op" }, ["What to do"]), opSelect]),
        el("div", { class: "adm-field" }, [el("label", {}, ["Value"]), valueBox]),
        preview,
      ]);
      rebuildOps();
      return { body, footer: [el("span", { class: "grow" }), el("button", { type: "button", class: "adm-btn", onclick: close }, ["Cancel"]), applyBtn] };
    });
  }

  // ===========================================================================
  // Import (with a preview of what will change)
  // ===========================================================================
  function diffTable(name, current, incoming) {
    const schema = SCHEMAS[name];
    const index = (rows) => {
      const m = new Map();
      rows.forEach((r) => {
        const k = keyOf(schema, r);
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(r);
      });
      return m;
    };
    const a = index(current);
    const b = index(incoming);
    const same = (x, y) => schema.fields.every((f) => display(x[f.key]).trim() === display(y[f.key]).trim());
    let added = 0;
    let removed = 0;
    let changed = 0;
    b.forEach((list, k) => {
      const cur = a.get(k) || [];
      list.forEach((r, i) => {
        if (i >= cur.length) added += 1;
        else if (!same(cur[i], r)) changed += 1;
      });
    });
    a.forEach((list, k) => {
      const inc = b.get(k) || [];
      if (list.length > inc.length) removed += list.length - inc.length;
    });
    return { added, removed, changed };
  }

  function openImportDialog(data, filename) {
    const known = TABLE_ORDER.filter((n) => Array.isArray(data[n]));
    if (!known.length) throw new Error("This file has none of the database tables, so there is nothing to import.");
    known.forEach((n) => {
      if (!data[n].every((r) => r && typeof r === "object" && !Array.isArray(r))) throw new Error("The " + SCHEMAS[n].label + " table contains something that is not a record.");
    });
    const incomingTables = {};
    TABLE_ORDER.forEach((n) => {
      incomingTables[n] = known.includes(n)
        ? data[n].map((r, i) => ({ id: i + 1, ...r }))
        : DBops.getTable(n);
    });
    const rowsHtml = known.map((n) => {
      const d = diffTable(n, DBops.getTable(n), incomingTables[n]);
      const s = summarize(checkTable(n, incomingTables[n], incomingTables));
      return { n, now: DBops.getTable(n).length, incoming: incomingTables[n].length, d, s };
    });
    const missing = TABLE_ORDER.filter((n) => !known.includes(n));
    const backup = el("input", { type: "checkbox", id: "adm-backup", ".checked": true });

    openModal("Import data", (close) => {
      const table = el("table", { class: "adm-import-table" }, [
        el("thead", {}, [el("tr", {}, ["Table", "Now", "In file", "Added", "Removed", "Changed", "Problems in file"].map((h, i) => el("th", { class: i ? "num" : "" }, [h])))]),
        el("tbody", {}, rowsHtml.map((r) => el("tr", {}, [
          el("td", {}, [SCHEMAS[r.n].label]),
          el("td", { class: "num" }, [String(r.now)]),
          el("td", { class: "num" }, [String(r.incoming)]),
          el("td", { class: "num" + (r.d.added ? " add" : "") }, [r.d.added ? "+" + r.d.added : "\u2013"]),
          el("td", { class: "num" + (r.d.removed ? " del" : "") }, [r.d.removed ? "\u2212" + r.d.removed : "\u2013"]),
          el("td", { class: "num" + (r.d.changed ? " chg" : "") }, [r.d.changed ? "~" + r.d.changed : "\u2013"]),
          el("td", { class: "num" + (r.s.error + r.s.warn ? " del" : "") }, [r.s.error + r.s.warn ? r.s.error + " errors, " + r.s.warn + " warnings" : "none"]),
        ]))),
      ]);
      const body = el("div", {}, [
        el("p", { class: "adm-dialog-text" }, [
          "File: " + filename + ". Importing replaces the tables below, and the imported data becomes the baseline that \u201cReset table\u201d returns to. Saved quotations are not touched.",
        ]),
        el("div", { class: "adm-import-scroll" }, [table]),
        missing.length ? el("p", { class: "adm-muted" }, ["Not in the file, so left as they are: " + missing.map((n) => SCHEMAS[n].label).join(", ") + "."]) : null,
        el("label", { class: "adm-check-row", for: "adm-backup" }, [backup, el("span", {}, ["Download a backup of my current data first"])]),
      ]);
      const importBtn = el("button", {
        type: "button",
        class: "adm-btn primary",
        onclick: async () => {
          try {
            if (backup.checked) download(JSON.stringify(DBops.exportAll(), null, 2), "estimator-data-backup-" + today() + ".json", "application/json");
            await DBops.importAll(data);
            undoStack.length = 0;
            redoStack.length = 0;
            selected = new Set();
            close();
            refreshBuilder(null, true);
            render();
            toast("Import complete. The imported data is now live and is the new reset baseline.");
          } catch (err) {
            toast("Could not import: " + err.message, { kind: "error" });
          }
        },
      }, ["Import data"]);
      return { body, footer: [el("span", { class: "grow" }), el("button", { type: "button", class: "adm-btn", onclick: close }, ["Cancel"]), importBtn] };
    }, { wide: true });
  }

  // ===========================================================================
  // Views: filtering, sorting, issues
  // ===========================================================================
  function matchesFilter(row, text, fieldKey, fields) {
    if (!text) return true;
    const needle = text.toLowerCase();
    const values = fieldKey === "all" ? fields.map((f) => row[f.key]) : [row[fieldKey]];
    return values.some((v) => display(v).toLowerCase().includes(needle));
  }

  function compareRows(a, b, field) {
    const av = a[field.key];
    const bv = b[field.key];
    const ae = isEmpty(av);
    const be = isEmpty(bv);
    if (ae || be) return ae === be ? 0 : ae ? 1 : -1;
    if (field.type === "number" || field.numericText) {
      const an = num(av);
      const bn = num(bv);
      if (Number.isFinite(an) && Number.isFinite(bn)) return an - bn;
      if (Number.isFinite(an) !== Number.isFinite(bn)) return Number.isFinite(an) ? -1 : 1;
    }
    return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" });
  }

  function valueFilterKey() {
    return activeTable + ":" + filterField;
  }

  function filtersActive() {
    return !!filterText || Object.keys(valueFilters).length > 0;
  }

  function getViewRows() {
    const schema = SCHEMAS[activeTable];
    const active = valueFilters[valueFilterKey()];
    const rows = DBops.getTable(activeTable)
      .filter((row) => matchesFilter(row, filterText, filterField, schema.fields))
      .filter((row) => {
        if (!active) return true;
        const values = filterField === "all" ? schema.fields.map((f) => display(row[f.key])) : [display(row[filterField])];
        return values.some((v) => active.has(v));
      });
    if (sortKey) {
      const field = schema.fields.find((f) => f.key === sortKey);
      if (field) {
        rows.sort((a, b) => {
          const r = compareRows(a, b, field);
          const empty = isEmpty(a[field.key]) || isEmpty(b[field.key]);
          return sortDirection === "asc" || empty ? r : -r;
        });
      }
    }
    return rows;
  }

  function allIssues() {
    const tables = {};
    TABLE_ORDER.forEach((n) => { tables[n] = DBops.getTable(n); });
    const out = {};
    TABLE_ORDER.forEach((n) => { out[n] = checkTable(n, tables[n], tables); });
    return out;
  }

  function groupByRow(issues) {
    const m = new Map();
    issues.forEach((i) => {
      if (!m.has(i.id)) m.set(i.id, []);
      m.get(i.id).push(i);
    });
    return m;
  }

  function goToTable(name, keepSelection) {
    activeTable = name;
    filterText = "";
    filterField = "all";
    valueFilters = {};
    sortKey = "";
    sortDirection = "asc";
    if (!keepSelection) selected = new Set();
    lastClickedId = null;
    highlightId = null;
  }

  function showRow(id) {
    if (!DBops.getTable(activeTable).some((r) => r.id === id)) return;
    if (!getViewRows().some((r) => r.id === id)) {
      filterText = "";
      filterField = "all";
      valueFilters = {};
    }
    highlightId = id;
    render();
    const tr = root.querySelector('tr[data-id="' + id + '"]');
    if (tr && tr.scrollIntoView) tr.scrollIntoView({ block: "center" });
    setTimeout(() => {
      if (highlightId === id) highlightId = null;
      const t = root.querySelector('tr[data-id="' + id + '"]');
      if (t) t.classList.remove("flash");
    }, 2600);
  }

  // ===========================================================================
  // Actions
  // ===========================================================================
  async function deleteRows(ids) {
    if (!ids.length) return;
    const name = activeTable;
    const rows = DBops.getTable(name);
    const label = ids.length === 1 ? labelOf(name, rows.find((r) => r.id === ids[0]) || {}) : ids.length + " rows";
    if (ids.length > 5) {
      const ok = await confirmDialog({
        title: "Delete " + ids.length + " rows?",
        message: "These rows will be removed from " + SCHEMAS[name].label + ". You can undo this afterwards.",
        confirmLabel: "Delete " + ids.length + " rows",
        danger: true,
      });
      if (!ok) return;
    }
    const gone = new Set(ids);
    await mutate("Delete " + label, () => DBops.setTable(name, DBops.getTable(name).filter((r) => !gone.has(r.id))));
    pruneSelection();
    render();
    toast("Deleted " + label, { action: { label: "Undo", run: () => stepHistory("undo") } });
  }

  async function resetActiveTable() {
    const schema = SCHEMAS[activeTable];
    const ok = await confirmDialog({
      title: "Reset " + schema.label + "?",
      message: "This puts the table back to its last imported (or original) data and discards your edits to it. You can undo this afterwards.",
      confirmLabel: "Reset table",
      danger: true,
    });
    if (!ok) return;
    await mutate("Reset " + schema.label, () => DBops.resetTable(activeTable));
    selected = new Set();
    render();
    toast(schema.label + " was reset.", { action: { label: "Undo", run: () => stepHistory("undo") } });
  }

  async function commitCell(rowId, field, control, savedRow) {
    const row = DBops.getTable(activeTable).find((r) => r.id === rowId) || savedRow;
    const res = normalizeValue(field, control.value);
    if (!res.ok) {
      control.value = display(row[field.key]);
      toast(field.label + ": " + res.error, { kind: "error" });
      return;
    }
    if (String(res.value) === display(row[field.key])) {
      control.value = display(res.value);
      return;
    }
    await mutate("Edit " + field.label + " of " + labelOf(activeTable, row), () => DBops.updateRow(activeTable, rowId, { [field.key]: res.value }));
    control.value = display(res.value);
    softRefresh();
  }

  // ===========================================================================
  // Building blocks
  // ===========================================================================
  function buildTabs(issuesByTable) {
    return el("div", { class: "admin-tabs", "data-slot": "tabs", role: "tablist" }, TABLE_ORDER.map((name) => {
      const s = summarize(issuesByTable[name]);
      const problems = s.error + s.warn;
      return el("button", {
        type: "button",
        role: "tab",
        "aria-selected": name === activeTable ? "true" : "false",
        class: "admin-tab" + (name === activeTable ? " active" : ""),
        onclick: () => { goToTable(name); render(); },
      }, [
        SCHEMAS[name].label,
        el("span", { class: "adm-count" }, [String(DBops.getTable(name).length)]),
        problems ? el("span", { class: "adm-badge" + (s.error ? " error" : ""), title: s.error + " errors, " + s.warn + " warnings" }, [String(problems)]) : null,
      ]);
    }));
  }

  function buildStatus(viewCount, issues) {
    const total = DBops.getTable(activeTable).length;
    const s = summarize(issues);
    const problems = s.error + s.warn;
    const parts = [el("span", {}, ["Showing " + viewCount + " of " + total + " row" + (total === 1 ? "" : "s")])];
    if (editing && selected.size) parts.push(el("span", { class: "adm-sep" }, ["\u00B7"]), el("span", {}, [selected.size + " selected"]));
    const right = problems
      ? el("button", { type: "button", class: "adm-status-btn warn", onclick: () => { showChecks = !showChecks; render(); } }, [
          "\u26A0 " + problems + " problem" + (problems === 1 ? "" : "s") + (s.error ? " (" + s.error + " need fixing)" : "") + " \u2014 " + (showChecks ? "hide" : "review"),
        ])
      : el("button", { type: "button", class: "adm-status-btn ok", onclick: () => { showChecks = !showChecks; render(); } }, [
          "\u2713 No problems found" + (s.info ? " \u00B7 " + s.info + " coverage note" + (s.info === 1 ? "" : "s") : ""),
        ]);
    return el("div", { class: "adm-status-line", "data-slot": "status" }, [el("div", {}, parts), right]);
  }

  function buildChecksPanel(issues) {
    const schema = SCHEMAS[activeTable];
    const rowsById = new Map(DBops.getTable(activeTable).map((r) => [r.id, r]));
    const order = DBops.getTable(activeTable).map((r) => r.id);
    const shown = issues
      .filter((i) => checkLevels[i.level] && rowsById.has(i.id))
      .sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || order.indexOf(a.id) - order.indexOf(b.id));
    const levelBox = (level, text) => el("label", { class: "adm-check-row" }, [
      el("input", {
        type: "checkbox",
        ".checked": !!checkLevels[level],
        onchange: (e) => { checkLevels[level] = e.target.checked; render(); },
      }),
      el("span", {}, [text]),
    ]);
    const icon = { error: "\u2716", warn: "\u26A0", info: "\u24D8" };
    const list = shown.slice(0, 150).map((i) => el("li", { class: "adm-issue " + i.level }, [
      el("span", { class: "adm-issue-icon", "aria-hidden": "true" }, [icon[i.level]]),
      el("span", { class: "adm-issue-row" }, [labelOf(activeTable, rowsById.get(i.id))]),
      el("span", { class: "adm-issue-msg" }, [i.msg]),
      el("button", { type: "button", class: "adm-link", onclick: () => showRow(i.id) }, ["Show row"]),
    ]));
    return el("div", { class: "adm-checks", "data-slot": "checks" }, [
      el("div", { class: "adm-checks-head" }, [
        el("strong", {}, ["Data checks \u2014 " + schema.label]),
        el("span", { class: "grow" }),
        levelBox("error", "Errors"),
        levelBox("warn", "Warnings"),
        levelBox("info", "Coverage notes"),
        el("button", { type: "button", class: "adm-icon-btn", "aria-label": "Close checks", onclick: () => { showChecks = false; render(); } }, ["\u2715"]),
      ]),
      shown.length
        ? el("ul", { class: "adm-issues" }, list.concat(shown.length > 150 ? [el("li", { class: "adm-muted" }, ["\u2026and " + (shown.length - 150) + " more"])] : []))
        : el("div", { class: "adm-muted adm-checks-empty" }, ["Nothing to show with the current selection."]),
    ]);
  }

  function applyRowIssues(tr, list) {
    const shownIssues = (list || []).filter((i) => i.level !== "info");
    tr.classList.remove("has-error", "has-warn");
    if (shownIssues.length) tr.classList.add(worstLevel(shownIssues) === "error" ? "has-error" : "has-warn");
    const status = tr.querySelector("td.adm-status");
    if (status) {
      status.innerHTML = "";
      if (shownIssues.length) {
        const worst = worstLevel(shownIssues);
        status.appendChild(el("span", {
          class: "adm-flag " + worst,
          title: shownIssues.map((i) => i.msg).join("\n"),
          "aria-label": shownIssues.map((i) => i.msg).join(". "),
          role: "img",
        }, [worst === "error" ? "\u2716" : "\u26A0"]));
      }
    }
    tr.querySelectorAll("[data-field]").forEach((c) => {
      const hit = shownIssues.filter((i) => i.field === c.dataset.field);
      c.classList.toggle("cell-flag", hit.length > 0);
      if (hit.length) c.setAttribute("title", hit.map((i) => i.msg).join("\n"));
      else c.removeAttribute("title");
    });
  }

  function renderRow(row, schema, viewIds, issueMap) {
    const tr = el("tr", { class: "adm-row" + (selected.has(row.id) ? " selected" : "") + (highlightId === row.id ? " flash" : ""), "data-id": String(row.id) });
    if (editing) {
      tr.appendChild(el("td", { class: "adm-sel" }, [
        el("input", {
          type: "checkbox",
          "aria-label": "Select " + labelOf(activeTable, row),
          ".checked": selected.has(row.id),
          onclick: (e) => {
            const on = e.target.checked;
            if (e.shiftKey && lastClickedId !== null) {
              const a = viewIds.indexOf(lastClickedId);
              const b = viewIds.indexOf(row.id);
              if (a >= 0 && b >= 0) {
                for (let i = Math.min(a, b); i <= Math.max(a, b); i += 1) {
                  if (on) selected.add(viewIds[i]); else selected.delete(viewIds[i]);
                }
              }
            } else if (on) selected.add(row.id);
            else selected.delete(row.id);
            lastClickedId = row.id;
            render();
          },
        }),
      ]));
    }
    tr.appendChild(el("td", { class: "adm-status" }));

    schema.fields.forEach((f) => {
      const value = display(row[f.key]);
      let control;
      if (f.options) {
        const opts = f.options.slice();
        if (value !== "" && !opts.includes(value)) opts.unshift(value);
        control = el("select", { "data-field": f.key, "aria-label": f.label, disabled: !editing }, (f.required ? [] : [el("option", { value: "" }, [""])]).concat(opts.map((o) => el("option", { value: o }, [o]))));
        control.value = value;
      } else {
        control = el("input", {
          type: "text",
          "data-field": f.key,
          "aria-label": f.label,
          autocomplete: "off",
          class: f.type === "number" || f.numericText ? "num" : "",
          readonly: !editing,
          ".value": value,
        });
      }
      control.style.minWidth = (f.w || 90) + "px";
      control.addEventListener("change", () => { if (editing) commitCell(row.id, f, control, row); });
      control.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          control.value = display((DBops.getTable(activeTable).find((r) => r.id === row.id) || row)[f.key]);
          control.blur();
        } else if ((e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") && control.tagName === "INPUT" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          const next = e.key === "ArrowUp" ? tr.previousElementSibling : tr.nextElementSibling;
          const target = next && next.querySelector('[data-field="' + f.key + '"]');
          if (target) { target.focus(); if (target.select) target.select(); }
          else control.blur();
        }
      });
      tr.appendChild(el("td", {}, [control]));
    });

    if (editing) {
      tr.appendChild(el("td", { class: "adm-actions" }, [
        el("button", { type: "button", class: "adm-icon-btn", title: "Edit in a form", "aria-label": "Edit " + labelOf(activeTable, row) + " in a form", onclick: () => openRecordDialog("edit", row) }, ["\u270E"]),
        el("button", { type: "button", class: "adm-icon-btn", title: "Duplicate", "aria-label": "Duplicate " + labelOf(activeTable, row), onclick: () => openRecordDialog("duplicate", row) }, ["\u29C9"]),
        el("button", { type: "button", class: "adm-icon-btn danger", title: "Delete", "aria-label": "Delete " + labelOf(activeTable, row), onclick: () => deleteRows([row.id]) }, ["\u2715"]),
      ]));
    }
    applyRowIssues(tr, issueMap.get(row.id));
    return tr;
  }

  function updateUndoButtons() {
    const u = root.querySelector('[data-slot="undo"]');
    const r = root.querySelector('[data-slot="redo"]');
    if (u) { u.disabled = !undoStack.length; u.title = undoStack.length ? "Undo: " + undoStack[undoStack.length - 1].label : "Nothing to undo"; }
    if (r) { r.disabled = !redoStack.length; r.title = redoStack.length ? "Redo: " + redoStack[redoStack.length - 1].label : "Nothing to redo"; }
  }

  // Lightweight refresh after a cell edit (keeps focus and scroll position).
  function softRefresh() {
    const issuesByTable = allIssues();
    const issues = issuesByTable[activeTable];
    const map = groupByRow(issues);
    const swap = (slot, node) => {
      const old = root.querySelector('[data-slot="' + slot + '"]');
      if (old) old.replaceWith(node);
    };
    swap("tabs", buildTabs(issuesByTable));
    swap("status", buildStatus(root.querySelectorAll("tbody tr[data-id]").length, issues));
    if (showChecks) swap("checks", buildChecksPanel(issues));
    root.querySelectorAll("tbody tr[data-id]").forEach((tr) => applyRowIssues(tr, map.get(Number(tr.dataset.id))));
    updateUndoButtons();
  }

  // ===========================================================================
  // Main render
  // ===========================================================================
  function render() {
    if (!window.DBops) return;
    const active = document.activeElement;
    const focusRole = active && root.contains(active) && active.dataset ? active.dataset.role : null;
    const caret = focusRole === "filter" ? active.selectionStart : null;
    const focusedValueIndex = focusRole === "value-filter" ? active.dataset.index : null;
    const valuesMenuOpen = !!root.querySelector(".admin-value-filter[open]");
    const oldScroll = root.querySelector(".adm-scroll");
    const scrollTop = oldScroll ? oldScroll.scrollTop : 0;
    const scrollLeft = oldScroll ? oldScroll.scrollLeft : 0;
    const pageY = window.scrollY;

    const schema = SCHEMAS[activeTable];
    const tableRows = DBops.getTable(activeTable);
    const issuesByTable = allIssues();
    const issues = issuesByTable[activeTable];
    const issueMap = groupByRow(issues);
    const rows = getViewRows();
    const viewIds = rows.map((r) => r.id);
    pruneSelection();

    root.innerHTML = "";
    const wrap = el("div", { class: "wrap admin-wrap" });

    wrap.appendChild(el("div", { class: "header" }, [
      el("div", {}, [el("div", { class: "eyebrow" }, ["Estimator"]), el("h1", {}, ["Database admin"])]),
    ]));

    // ---- top bar
    const importInput = el("input", {
      type: "file",
      accept: "application/json,.json",
      style: "display:none",
      onchange: async (e) => {
        const file = e.target.files[0];
        e.target.value = "";
        if (!file) return;
        try {
          openImportDialog(JSON.parse(await file.text()), file.name);
        } catch (err) {
          toast("Could not read that file: " + err.message, { kind: "error" });
        }
      },
    });
    wrap.appendChild(el("div", { class: "adm-topbar" }, [
      el("label", { class: "adm-switch", title: editing ? "Turn off to lock the data against accidental changes" : "Turn on to edit" }, [
        el("input", {
          type: "checkbox",
          role: "switch",
          ".checked": editing,
          onchange: (e) => {
            editing = e.target.checked;
            try { window.localStorage.setItem("admin_editing", editing ? "1" : "0"); } catch (err) { /* ignore */ }
            if (!editing) selected = new Set();
            render();
          },
        }),
        el("span", { class: "adm-switch-track" }),
        el("span", {}, [editing ? "Editing" : "Locked (read-only)"]),
      ]),
      editing ? el("button", { type: "button", class: "adm-btn", "data-slot": "undo", onclick: () => stepHistory("undo") }, ["\u21B6 Undo"]) : null,
      editing ? el("button", { type: "button", class: "adm-btn", "data-slot": "redo", onclick: () => stepHistory("redo") }, ["\u21B7 Redo"]) : null,
      el("span", { class: "grow" }),
      el("button", { type: "button", class: "adm-btn", onclick: () => download(JSON.stringify(DBops.exportAll(), null, 2), "estimator-data-" + today() + ".json", "application/json") }, ["Export all (JSON)"]),
      editing ? el("button", { type: "button", class: "adm-btn", onclick: () => importInput.click() }, ["Import\u2026"]) : null,
      importInput,
    ]));

    wrap.appendChild(buildTabs(issuesByTable));
    wrap.appendChild(el("p", { class: "adm-hint" }, [schema.hint]));

    // ---- search / filter toolbar
    const filterInput = el("input", {
      type: "text",
      "data-role": "filter",
      placeholder: "Search " + schema.label.toLowerCase() + "\u2026  (press / )",
      "aria-label": "Search rows",
      ".value": filterText,
      oninput: (e) => { filterText = e.target.value; render(); },
    });
    const filterSelect = el("select", {
      "data-role": "filter-field",
      "aria-label": "Search in column",
      onchange: (e) => { filterField = e.target.value; render(); },
    }, [el("option", { value: "all" }, ["All columns"])].concat(schema.fields.map((f) => el("option", { value: f.key }, [f.label]))));
    filterSelect.value = filterField;

    const vKey = valueFilterKey();
    const uniqueValues = Array.from(new Set(tableRows.flatMap((row) =>
      filterField === "all" ? schema.fields.map((f) => display(row[f.key])) : [display(row[filterField])]
    ))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
    const selectedValues = valueFilters[vKey];
    const valueMenu = el("details", { class: "admin-value-filter" }, [
      el("summary", {}, ["Values (" + (selectedValues ? selectedValues.size + " selected" : "all") + ")"]),
      el("div", { class: "admin-value-menu" }, [
        el("div", { class: "admin-value-actions" }, [
          el("button", { type: "button", class: "admin-value-action", onclick: () => { delete valueFilters[vKey]; render(); } }, ["Select all"]),
          el("button", { type: "button", class: "admin-value-action", onclick: () => { valueFilters[vKey] = new Set(); render(); } }, ["Clear all"]),
        ]),
      ].concat(uniqueValues.map((value, index) => el("label", { class: "admin-value-option" }, [
        el("input", {
          type: "checkbox",
          "data-role": "value-filter",
          "data-index": String(index),
          ".checked": !selectedValues || selectedValues.has(value),
          onchange: (e) => {
            const next = new Set(valueFilters[vKey] || uniqueValues);
            if (e.target.checked) next.add(value); else next.delete(value);
            if (next.size === uniqueValues.length) delete valueFilters[vKey]; else valueFilters[vKey] = next;
            render();
          },
        }),
        el("span", {}, [value || "(Blanks)"]),
      ])))),
    ]);

    const toolbar = [filterInput, filterSelect, valueMenu];
    if (filtersActive()) {
      toolbar.push(el("button", { type: "button", class: "adm-btn", onclick: () => { filterText = ""; filterField = "all"; valueFilters = {}; render(); } }, ["Clear filters"]));
    }
    toolbar.push(el("span", { class: "grow" }));
    if (editing) {
      toolbar.push(el("button", { type: "button", class: "adm-btn primary", onclick: () => openRecordDialog("add") }, ["+ Add record"]));
      toolbar.push(el("button", {
        type: "button",
        class: "adm-btn",
        title: selected.size ? "Edit the selected rows" : "Edit every row currently shown",
        onclick: () => openBulkDialog(selected.size ? rows.filter((r) => selected.has(r.id)) : rows),
      }, ["Bulk edit\u2026"]));
    }
    toolbar.push(el("button", { type: "button", class: "adm-btn", onclick: () => exportCSV(activeTable) }, ["Export CSV"]));
    if (editing) toolbar.push(el("button", { type: "button", class: "adm-btn danger-outline", onclick: resetActiveTable }, ["Reset table"]));
    wrap.appendChild(el("div", { class: "admin-toolbar" }, toolbar));

    wrap.appendChild(buildStatus(rows.length, issues));
    if (showChecks) wrap.appendChild(buildChecksPanel(issues));

    // ---- selection bar
    if (editing && selected.size) {
      wrap.appendChild(el("div", { class: "adm-selbar" }, [
        el("strong", {}, [selected.size + " selected"]),
        el("button", { type: "button", class: "adm-btn", onclick: () => openBulkDialog(rows.filter((r) => selected.has(r.id))) }, ["Bulk edit\u2026"]),
        el("button", { type: "button", class: "adm-btn danger-outline", onclick: () => deleteRows(Array.from(selected)) }, ["Delete selected"]),
        el("span", { class: "grow" }),
        el("button", { type: "button", class: "adm-link", onclick: () => { selected = new Set(); render(); } }, ["Clear selection"]),
      ]));
    }

    // ---- table
    const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
    const headCells = [];
    if (editing) {
      headCells.push(el("th", { class: "adm-sel" }, [
        el("input", {
          type: "checkbox",
          "aria-label": "Select all shown rows",
          ".checked": allSelected,
          onclick: (e) => {
            if (e.target.checked) rows.forEach((r) => selected.add(r.id));
            else rows.forEach((r) => selected.delete(r.id));
            render();
          },
        }),
      ]));
    }
    headCells.push(el("th", { class: "adm-status" }, [""]));
    schema.fields.forEach((f) => {
      const isSorted = sortKey === f.key;
      headCells.push(el("th", { "aria-sort": isSorted ? (sortDirection === "asc" ? "ascending" : "descending") : "none" }, [
        el("button", {
          type: "button",
          class: "admin-sort-btn",
          "aria-label": "Sort by " + f.label,
          onclick: () => {
            if (sortKey === f.key) sortDirection = sortDirection === "asc" ? "desc" : "asc";
            else { sortKey = f.key; sortDirection = "asc"; }
            render();
          },
        }, [f.label + (isSorted ? (sortDirection === "asc" ? " \u25B2" : " \u25BC") : "")]),
      ]));
    });
    if (editing) headCells.push(el("th", { class: "adm-actions" }, [""]));

    const colCount = headCells.length;
    const tbody = el("tbody", {}, rows.length
      ? rows.map((row) => renderRow(row, schema, viewIds, issueMap))
      : [el("tr", {}, [el("td", { colspan: String(colCount), class: "empty-state" }, [
          tableRows.length
            ? el("span", {}, ["No rows match. ", el("button", { type: "button", class: "adm-link", onclick: () => { filterText = ""; filterField = "all"; valueFilters = {}; render(); } }, ["Clear filters"])])
            : el("span", {}, ["This table is empty. ", editing ? el("button", { type: "button", class: "adm-link", onclick: () => openRecordDialog("add") }, ["Add the first record"]) : null]),
        ])])]);
    const table = el("table", { class: "admin-table adm-table" }, [el("thead", {}, [el("tr", {}, headCells)]), tbody]);
    wrap.appendChild(el("div", { class: "card admin-card" }, [el("div", { class: "adm-scroll" }, [table])]));

    root.appendChild(wrap);

    const newScroll = root.querySelector(".adm-scroll");
    if (newScroll) { newScroll.scrollTop = scrollTop; newScroll.scrollLeft = scrollLeft; }
    window.scrollTo(0, pageY);
    if (valuesMenuOpen) { const d = root.querySelector(".admin-value-filter"); if (d) d.open = true; }
    if (focusRole) {
      const selector = focusRole === "value-filter" ? '[data-role="value-filter"][data-index="' + focusedValueIndex + '"]' : '[data-role="' + focusRole + '"]';
      const node = root.querySelector(selector);
      if (node) {
        node.focus();
        if (focusRole === "filter" && typeof caret === "number") node.setSelectionRange(caret, caret);
      }
    }
    updateUndoButtons();
  }

  // ===========================================================================
  // Keyboard shortcuts
  // ===========================================================================
  document.addEventListener("keydown", (e) => {
    if (root.style.display === "none" || (root.parentNode && root.style.display === "none")) return;
    const page = document.getElementById("admin-app");
    if (!page || page.style.display === "none") return;
    if (e.key === "Escape" && modalStack.length) {
      modalStack[modalStack.length - 1].close();
      return;
    }
    if (modalStack.length) return;
    const tag = e.target && e.target.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if (typing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && editing) {
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); stepHistory("undo"); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); stepHistory("redo"); }
    } else if (e.key === "/" && !mod) {
      const f = root.querySelector('[data-role="filter"]');
      if (f) { e.preventDefault(); f.focus(); f.select(); }
    }
  });

  window.renderAdmin = render;
  window.DBReady.then(render).catch((err) => window.reportDBError(err));
})();
