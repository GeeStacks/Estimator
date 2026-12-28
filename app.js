(function () {
  const FIELD_ORDER = ["brand", "at", "poles", "model"];
  const BUSBAR_SAFETY_FACTOR = 1.2;
  const MAIN_BRANCH_INTERVAL_MM = 15;
  const DEFAULT_STEEL_SHEET_PRICE = 1800;
  const DEFAULT_BOX_SAFETY_FACTOR = 1.2;
  const BOX_SAFETY_FACTOR_STORAGE_KEY = "box_safety_factor";

  function boxSafetyFactorStorageKey(type) {
    return BOX_SAFETY_FACTOR_STORAGE_KEY + "_" + encodeURIComponent(type);
  }

  function loadBoxSafetyFactor(type, defaultFactor) {
    try {
      const storageKey = boxSafetyFactorStorageKey(type);
      let saved = localStorage.getItem(storageKey);
      if (saved === null && type === "MDP") {
        saved = localStorage.getItem(BOX_SAFETY_FACTOR_STORAGE_KEY);
        if (saved !== null) {
          saved = JSON.stringify({ value: Number(saved), defaultFactor });
          localStorage.setItem(storageKey, saved);
          localStorage.removeItem(BOX_SAFETY_FACTOR_STORAGE_KEY);
        }
      }
      if (saved === null) return defaultFactor;
      let parsed;
      try {
        parsed = JSON.parse(saved);
      } catch (error) {
        parsed = saved;
      }
      if (parsed && typeof parsed === "object" && parsed.defaultFactor !== defaultFactor) {
        localStorage.removeItem(storageKey);
        return defaultFactor;
      }
      const factor = Number(parsed && typeof parsed === "object" ? parsed.value : parsed);
      if ((!parsed || typeof parsed !== "object") && factor === DEFAULT_BOX_SAFETY_FACTOR) {
        localStorage.removeItem(storageKey);
        return defaultFactor;
      }
      if (Number.isFinite(factor) && factor >= 1) return factor;
      console.error("Stored box safety factor is invalid; using the box type default.", saved);
      return defaultFactor;
    } catch (error) {
      console.error("Unable to load box safety factor.", error);
      return defaultFactor;
    }
  }

  function saveBoxSafetyFactor() {
    try {
      const defaults = BOX_PRICING.find((row) => row.panel_type === panelType);
      const defaultFactor = defaults ? Number(defaults.safety_factor) : DEFAULT_BOX_SAFETY_FACTOR;
      localStorage.setItem(
        boxSafetyFactorStorageKey(panelType),
        JSON.stringify({ value: boxSafetyFactor, defaultFactor })
      );
    } catch (error) {
      console.error("Unable to save box safety factor.", error);
    }
  }

  // ---- Busbar helpers ----
  function sortedBusbarsForType(type) {
    return BUSBARS.filter((b) => b.type === type).sort((a, b) => Number(a.at) - Number(b.at));
  }

  // Same bracket if it exists; otherwise round UP to the next higher one.
  function lookupBusbar(type, at) {
    const list = sortedBusbarsForType(type);
    if (type === "MCB") return list[0] || null;
    const idx = list.findIndex((b) => Number(at) <= Number(b.at));
    return idx === -1 ? null : list[idx];
  }

  // Walks a sorted list backward from matchIdx looking for the first row
  // whose `field` value differs from the matched row's. Several consecutive
  // AT brackets often share the same physical conductor/lug size (priced
  // differently for other reasons), so stepping down by table row alone can
  // land on a row that's technically "lower" but physically the same size.
  // This steps down to an actually smaller size. Falls back to the matched
  // row itself if nothing smaller exists.
  function stepDownByDistinctValue(list, matchIdx, field) {
    const matchValue = list[matchIdx][field];
    for (let i = matchIdx - 1; i >= 0; i--) {
      if (list[i][field] !== matchValue) return list[i];
    }
    return list[matchIdx];
  }

  // Same-or-next-higher bracket (as above), then step DOWN to the next
  // actually-smaller conductor size from that match. Used for ground and
  // neutral busbars alike.
  function lookupBusbarOneDown(type, at) {
    const list = sortedBusbarsForType(type);
    const idx = type === "MCB" ? 0 : list.findIndex((b) => Number(at) <= Number(b.at));
    if (idx === -1) return null; // AT exceeds every bracket for this type
    return stepDownByDistinctValue(list, idx, "needed");
  }

  // Names the exact busbar row a price came from, so the builder can show it
  // next to the price, e.g. "6MM X 30MM ... \u00b7 MCCB 400A row (for 350A)".
  function busbarSpecText(row, requestedAt, note) {
    if (!row) return null;
    let where = row.type === "MCB" ? "MCB bar" : row.type + " " + row.at + "A row";
    if (note) where += " (" + note + ")";
    else if (row.type !== "MCB" && Number(row.at) !== Number(requestedAt)) where += " (for " + requestedAt + "A)";
    return row.needed + " \u00b7 " + where;
  }

  function pairedQty(rawQty) {
    return Math.ceil(rawQty / 2);
  }

  // ---- Mech lugs helpers ----
  // Match a breaker's AT to a mech lugs bracket. Brackets are discrete
  // ratings (16A, 20A, 25A...), so an AT that falls between brackets rounds
  // UP to the next available one (e.g. a 10A breaker uses the 16A lugs).
  function lookupMechLugs(at) {
    const numAt = Number(at);
    if (!Number.isFinite(numAt)) return null;
    const candidates = MECH_LUGS.filter((r) => Number(r.ampere_trip) >= numAt);
    if (!candidates.length) return null;
    return candidates.reduce((best, r) =>
      Number(r.ampere_trip) < Number(best.ampere_trip) ? r : best
    );
  }

  // Mech lugs cost for the main breaker only. `multiplier` lets the main
  // feed be sized up (2x/3x parallel lug sets) independent of branches.
  function computeMainMechLugs(multiplier) {
    const buckets = {};
    let cost = 0;
    let missing = 0;

    if (!main.spare) {
      const rowData = resolveRowData(main);
      // MCBs don't use mech lugs (same rule as ground lugs below).
      if (rowData && rowData.type !== "MCB") {
        const lug = lookupMechLugs(rowData.at);
        if (!lug) {
          missing += main.qty;
        } else {
          const effectiveMultiplier = panelType === "ECB" ? multiplier * 2 : multiplier;
          const totalSets = main.qty * rowData.poles * lug.sets * effectiveMultiplier;
          const lineCost = totalSets * lug.price;
          cost += lineCost;
          const key = lug.ampere_trip + "|" + lug.mech_lugs_size;
          buckets[key] = {
            ampereTrip: lug.ampere_trip, size: lug.mech_lugs_size, sets: totalSets, cost: lineCost,
            catNo: lug.cat_no, unitPrice: lug.price, ats: [Number(rowData.at)],
          };
        }
      }
    }

    const breakdown = Object.values(buckets).sort((a, b) => a.ampereTrip - b.ampereTrip);
    return { cost, missing, breakdown, multiplier: panelType === "ECB" ? multiplier * 2 : multiplier };
  }

  // Mech lugs cost across the branch breakers only (unchanged: one
  // bracket's worth of lug sets per pole, per selected breaker).
  function computeBranchMechLugs() {
    const buckets = {};
    let cost = 0;
    let missing = 0;

    activeBranches().forEach((sel) => {
      if (sel.spare || sel.space) return; // spare/space positions carry no lugs
      const rowData = resolveRowData(sel);
      if (!rowData) return;
      if (rowData.type === "MCB") return; // MCBs don't use mech lugs
      const lug = lookupMechLugs(rowData.at);
      if (!lug) {
        missing += sel.qty;
        return;
      }
      const totalSets = sel.qty * rowData.poles * lug.sets;
      const lineCost = totalSets * lug.price;
      cost += lineCost;
      const key = lug.ampere_trip + "|" + lug.mech_lugs_size;
      if (!buckets[key]) {
        buckets[key] = { ampereTrip: lug.ampere_trip, size: lug.mech_lugs_size, sets: 0, cost: 0, catNo: lug.cat_no, unitPrice: lug.price, ats: [] };
      }
      if (!buckets[key].ats.includes(Number(rowData.at))) buckets[key].ats.push(Number(rowData.at));
      buckets[key].sets += totalSets;
      buckets[key].cost += lineCost;
    });

    const breakdown = Object.values(buckets).sort((a, b) => a.ampereTrip - b.ampereTrip);
    return { cost, missing, breakdown };
  }

  // ---- Ground lugs / ground busbar helpers ----
  // "One size down" means an actually smaller physical lug size, not just
  // the next row down. Several consecutive AT brackets often share the same
  // mech_lugs_size (priced differently at higher AT for other reasons), so
  // this walks down until the size itself changes. If the matched bracket
  // is already the smallest size available, there's nothing smaller.
  function sortedMechLugsAsc() {
    return [...MECH_LUGS].sort((a, b) => Number(a.ampere_trip) - Number(b.ampere_trip));
  }

  function lookupGroundLug(at) {
    const sorted = sortedMechLugsAsc();
    const matchIdx = sorted.findIndex((r) => Number(r.ampere_trip) >= Number(at));
    if (matchIdx === -1) return null; // AT exceeds the mech lugs table entirely
    return stepDownByDistinctValue(sorted, matchIdx, "mech_lugs_size");
  }

  // 1 ground lug per breaker (not per pole), across main + branches.
  function computeGroundLugs() {
    const buckets = {};
    let cost = 0;
    let missing = 0;

    function consider(sel) {
      if (sel.spare || sel.space) return;
      const rowData = resolveRowData(sel);
      if (!rowData) return;
      if (rowData.type === "MCB") return; // MCBs don't use mech/ground lugs
      const groundLug = lookupGroundLug(rowData.at);
      if (!groundLug) {
        missing += sel.qty;
        return;
      }
      const qty = sel.qty; // 1 lug per breaker
      const lineCost = qty * groundLug.price;
      cost += lineCost;
      const key = groundLug.ampere_trip + "|" + groundLug.mech_lugs_size;
      if (!buckets[key]) {
        buckets[key] = { ampereTrip: groundLug.ampere_trip, size: groundLug.mech_lugs_size, qty: 0, cost: 0, catNo: groundLug.cat_no, unitPrice: groundLug.price, ats: [] };
      }
      if (!buckets[key].ats.includes(Number(rowData.at))) buckets[key].ats.push(Number(rowData.at));
      buckets[key].qty += qty;
      buckets[key].cost += lineCost;
    }

    consider(main);
    activeBranches().forEach(consider);

    const breakdown = Object.values(buckets).sort((a, b) => a.ampereTrip - b.ampereTrip);
    return { cost, missing, breakdown };
  }

  // Alternative grounding busbar sizing: for every breaker that needs
  // grounding (same population as computeGroundLugs — main + non-MCB,
  // non-spare branches), find that breaker's OWN connection lug, step down
  // one physical size for the grounding lug, and sum the selected lugs'
  // widths (W, mm). The busbar width itself is this sum + 50mm (bending
  // clearance + mounting), but the +50mm is added by the caller — this
  // returns the raw lug-width sum, since that's the "total" the 250mm
  // threshold is checked against before the alternative method kicks in.
  function computeGroundingLugWidthTotal() {
    let totalWidth = 0;
    let count = 0;
    let missing = 0; // breaker's own connection lug couldn't be resolved
    let flagged = 0; // own lug resolved, but no smaller size exists — manual review
    const breakdown = [];

    function consider(sel) {
      if (sel.spare || sel.space) return;
      const rowData = resolveRowData(sel);
      if (!rowData) return;
      if (rowData.type === "MCB") return; // MCBs don't use mech/ground lugs
      const clearanceRow = lookupClearance(rowData.at);
      const ownLug = lookupLugDimensionsForAt(rowData.at, clearanceRow);
      if (!ownLug) {
        missing += sel.qty;
        return;
      }
      const groundingLug = lugDimensionsOneDown(ownLug.cat_no);
      if (!groundingLug) {
        flagged += sel.qty;
        return;
      }
      const width = Number(groundingLug.W) || 0;
      totalWidth += width * sel.qty;
      count += sel.qty;
      breakdown.push({ at: rowData.at, catNo: groundingLug.cat_no, width, qty: sel.qty });
    }

    consider(main);
    activeBranches().forEach(consider);

    return { totalWidth, count, missing, flagged, breakdown };
  }

  // Total quantity of active (non-spare, resolved) branch breakers. Used as
  // the lookup key for the "in stock" grounding busbar table.
  function totalActiveBranchQty() {
    return activeBranches().reduce((sum, sel) => sum + (resolveRowData(sel) ? sel.qty : 0), 0);
  }

  // Same-or-next-higher bracket by branch count (brackets are discrete:
  // 10, 12, 14... 32), same round-up convention as the other lookup tables.
  function lookupGroundingBusbarByBranches(branchCount) {
    const sorted = [...GROUNDING_BUSBARS].sort((a, b) => Number(a.branches) - Number(b.branches));
    const idx = sorted.findIndex((r) => Number(branchCount) <= Number(r.branches));
    return idx === -1 ? null : sorted[idx];
  }

  // Ground busbar: same-or-next-higher bracket as the main breaker's own
  // busbar, then one size down from that, priced at a flat standard length
  // rather than measured cuts.
  function computeGroundBusbar() {
    const mainData = resolveRowData(main);
    if (!mainData) return null;

    if (busbarSourceMode === "inStock") {
      const branchCount = totalActiveBranchQty();
      const row = lookupGroundingBusbarByBranches(branchCount);
      return {
        source: "inStock",
        branchCount,
        cost: row ? row.cost : null,
        exceedsTable: !row,
      };
    }

    const groundBusbar = lookupBusbarOneDown(mainData.type, mainData.at);
    const lugWidthTotal = computeGroundingLugWidthTotal();
    // Alternative sizing only kicks in once the summed lug widths exceed
    // 250mm — below that, the standard flat-length constant is still used.
    const useLugWidthMethod = lugWidthTotal.totalWidth > 250;
    const standardLength = useLugWidthMethod
      ? lugWidthTotal.totalWidth + 50
      : CONSTANTS.ground_bus_length_mm || 0;
    const BAR_LENGTH = 6000;
    const pctOfBar = standardLength / BAR_LENGTH;
    const busbarPrice = groundBusbar ? groundBusbar.price : null;
    const cost = busbarPrice !== null ? pctOfBar * busbarPrice : null;

    return {
      source: "custom",
      standardLength, pctOfBar, busbarPrice,
      busbarNeeded: groundBusbar ? groundBusbar.needed : null,
      busbarSpec: busbarSpecText(groundBusbar, mainData.at, "one size below the main's bar"),
      exceedsTable: !groundBusbar,
      cost,
      widthMethod: useLugWidthMethod ? "lugWidth" : "standard",
      lugWidthTotal: useLugWidthMethod ? lugWidthTotal : null,
    };
  }

  // Wiring description shown in the panel info bar. 400V always wins,
  // regardless of pole count; otherwise it's driven by the main's poles.
  function supplyDescription(voltage, poles) {
    if (voltage === 400) return "3PH, 4W+G";
    if (poles === 1 || poles === 2) return "1PH,2W+G";
    if (poles === 3) return "3PH, 3W+G";
    return "\u2014";
  }

  // Neutral busbar: same-or-next-higher bracket as the main breaker's own
  // busbar, then one size down from that (same rule as ground). Disabled
  // entirely by the "needs neutral bar" toggle for 3-phase-only panels.
  function computeNeutralBusbar(enabled) {
    if (!enabled) {
      return { enabled: false, source: busbarSourceMode, cost: 0 };
    }

    if (busbarSourceMode === "inStock") {
      const branchCount = totalActiveBranchQty();
      const row = lookupGroundingBusbarByBranches(branchCount);
      return {
        enabled: true,
        source: "inStock",
        branchCount,
        cost: row ? row.cost : null,
        exceedsTable: !row,
      };
    }

    const mainData = resolveRowData(main);
    const lugWidthTotal = computeGroundingLugWidthTotal();
    const useLugWidthMethod = lugWidthTotal.totalWidth > 250;
    const standardLength = useLugWidthMethod
      ? lugWidthTotal.totalWidth + 50
      : CONSTANTS.neutral_bus_length_mm || 0;
    if (!mainData) {
      return {
        enabled: true, source: "custom", standardLength, busbarPrice: null, busbarNeeded: null, exceedsTable: false, cost: null,
        widthMethod: useLugWidthMethod ? "lugWidth" : "standard",
        lugWidthTotal: useLugWidthMethod ? lugWidthTotal : null,
      };
    }
    const neutralBusbar = lookupBusbarOneDown(mainData.type, mainData.at);
    const BAR_LENGTH = 6000;
    const pctOfBar = standardLength / BAR_LENGTH;
    const busbarPrice = neutralBusbar ? neutralBusbar.price : null;
    const cost = busbarPrice !== null ? pctOfBar * busbarPrice : null;
    return {
      enabled: true, source: "custom", standardLength, pctOfBar, busbarPrice,
      busbarNeeded: neutralBusbar ? neutralBusbar.needed : null,
      busbarSpec: busbarSpecText(neutralBusbar, mainData.at, "one size below the main's bar"),
      exceedsTable: !neutralBusbar,
      cost,
      widthMethod: useLugWidthMethod ? "lugWidth" : "standard",
      lugWidthTotal: useLugWidthMethod ? lugWidthTotal : null,
    };
  }

  // Busbar gutter: the user picks a specific busbar (by type+AT, from the
  // same BUSBARS table used everywhere else), a length, and how many of
  // that busbar the gutter carries — cost uses the same %-of-a-6000mm-bar
  // pricing as every other custom busbar calc, just multiplied by qty.
  function computeBusbarGutterCost() {
    if (!busbarGutter || (panelType !== "Gutter" && panelType !== "Pull Box")) return null;
    // 2 insulator supports per busbar, regardless of whether a busbar size
    // has been picked yet (the quantity of busbars alone determines this).
    const insulatorCount = busbarGutterQty * 2;
    const insulatorCost = insulatorCount * insulatorSupportPrice;
    if (!busbarGutterKey) {
      return {
        cost: null, busbar: null, length: busbarGutterLength, qty: busbarGutterQty,
        insulatorCount, insulatorCost, busbarCost: null,
      };
    }
    const [type, atStr] = busbarGutterKey.split("|");
    const at = Number(atStr);
    const busbar = BUSBARS.find((b) => b.type === type && Number(b.at) === at) || null;
    const BAR_LENGTH = 6000;
    const pctOfBar = busbarGutterLength / BAR_LENGTH;
    const busbarCost = busbar ? pctOfBar * busbar.price * busbarGutterQty : null;
    const cost = busbarCost !== null ? busbarCost + insulatorCost : null;
    return {
      cost, busbar, length: busbarGutterLength, qty: busbarGutterQty, pctOfBar,
      insulatorCount, insulatorCost, busbarCost,
    };
  }

  // ---- Box dimensioning helpers ----
  // Match breaker type first, then round the selected rating (AT or frame)
  // up; only supported pole counts can resolve a table width.
  function lookupPanelBoxDimensions(dimensions, type, rating, poles, ratingField) {
    const typeRows = dimensions.filter((r) => r.type === type);
    if (!typeRows.length) return null;

    const bracketField = ratingField || "at";
    let row = null;
    if (type === "MCB") {
      row = typeRows.find((r) => r[bracketField] === null) || null;
    } else {
      const sorted = typeRows.sort((a, b) => Number(a[bracketField]) - Number(b[bracketField]));
      row = sorted.find((r) => Number(rating) <= Number(r[bracketField]));
    }

    if (!row) return null;
    // 1-pole mains use the 2-pole configuration.
    const widthKey = Number(poles) === 1 || Number(poles) === 2 ? "width_2_pole" : Number(poles) === 3 ? "width_3_pole" : null;
    return widthKey && row[widthKey] != null ? { ...row, width: row[widthKey] } : null;
  }

  function lookupEcbBoxDimensions(breaker) {
    let row = null;
    if (breaker.type === "MCB") {
      row = ECB_BOX_DIMENSIONS.find((r) => r.type === "MCB" && r.frame === null) || null;
    } else if (breaker.type === "MCCB") {
      const modelData = BREAKERS.find(
        (r) => r.type === "MCCB" && r.brand === breaker.brand && r.model === breaker.model
      );
      if (!modelData || modelData.frame == null || !Number.isFinite(Number(modelData.frame))) return null;

      const frame = Number(modelData.frame);
      const sorted = ECB_BOX_DIMENSIONS
        .filter((r) => r.type === "MCCB")
        .sort((a, b) => Number(a.frame) - Number(b.frame));
      row = sorted.find((r) => frame <= Number(r.frame)) || null;
    }

    if (!row) return null;
    // 1-pole mains use the 2-pole configuration.
    const widthKey =
      Number(breaker.poles) === 1 || Number(breaker.poles) === 2
        ? "width_2_pole"
        : Number(breaker.poles) === 3 ? "width_3_pole" : null;
    return widthKey && row[widthKey] != null ? { ...row, width: row[widthKey] } : null;
  }

  function lookupClearance(at) {
    const sorted = [...CLEARANCE].sort((a, b) => Number(a.at) - Number(b.at));
    const idx = sorted.findIndex((r) => Number(at) <= Number(r.at));
    return idx === -1 ? null : sorted[idx];
  }

  function lookupLugDimensions(catNo) {
    return LUG_DIMENSIONS.find((r) => r.cat_no === catNo) || null;
  }

  function lookupLugDimensionsForAt(at, clearanceRow) {
    const mechLug = lookupMechLugs(at);
    const catNo = mechLug && mechLug.cat_no ? mechLug.cat_no : clearanceRow && clearanceRow.mgl_cat_no;
    return lookupLugDimensions(catNo);
  }

  // Physical lug catalog, smallest to largest, using L (overall length) as
  // the size proxy since LUG_DIMENSIONS has no single "AT" field to sort by.
  function sortedLugDimensionsAsc() {
    return [...LUG_DIMENSIONS].sort((a, b) => Number(a.L) - Number(b.L));
  }

  // Steps from a given lug catalog number down to the next actually-smaller
  // physical size (skipping any tied L values), same "one size down" idea
  // used elsewhere for busbars/mech lugs. Returns null if catNo isn't found
  // or is already the smallest size available — callers should treat null
  // as "needs manual review", never silently fall back to an incompatible
  // (same-or-larger) lug.
  function lugDimensionsOneDown(catNo) {
    const sorted = sortedLugDimensionsAsc();
    const matchIdx = sorted.findIndex((r) => r.cat_no === catNo);
    if (matchIdx === -1) return null;
    for (let i = matchIdx - 1; i >= 0; i--) {
      if (Number(sorted[i].L) !== Number(sorted[matchIdx].L)) return sorted[i];
    }
    return null;
  }

  function lugFactorMultiplier(at) {
    return Number(at) >= 400 ? 1.0 : 0.7;
  }

  function activeBranches() {
    return panelType === "ECB" ? [] : branches;
  }

  // Same-or-next-higher AT match against the ATS/MTS table, scoped to the
  // matching pole count (2P and 3P have separate bracket ladders).
  function lookupAtsMts(at, poles) {
    // 1-pole mains use the 2-pole rows.
    const lookupPole = Number(poles) === 1 ? 2 : Number(poles);
    const candidates = ATS_MTS.filter((r) => Number(r.pole) === lookupPole);
    const sorted = candidates.sort((a, b) => Number(a.max) - Number(b.max));
    const idx = sorted.findIndex((r) => Number(at) <= Number(r.max));
    return idx === -1 ? null : sorted[idx];
  }

  // Only applies when the panel type is MTS/MTS MDP or ATS/ATS MDP.
  // MTS: bending cost = (ATS/MTS table's Total Length / 6000) * the main
  // breaker's own busbar bracket price.
  // ATS: adds the table's Controller + Accessories costs (flat, not
  // length-based). Neither applies to the other panel type per spec.
  // Bending cost applies to BOTH MTS and ATS (same length/busbar-price
  // formula). ATS additionally adds Controller + Accessories on top.
  function computeAtsMtsCost() {
    if (panelType !== "MTS/ MTS MDP" && panelType !== "ATS/ATS MDP") return null;
    const mainData = resolveRowData(main);
    if (!mainData) return { cost: 0, breakdown: [], atsRow: null, exceedsTable: false, noMain: true };

    const atsRow = lookupAtsMts(mainData.at, mainData.poles);
    if (!atsRow) return { cost: 0, breakdown: [], atsRow: null, exceedsTable: true };

    const breakdown = [];
    let cost = 0;

    const busbar = lookupBusbar(mainData.type, mainData.at);
    const busbarPrice = busbar ? busbar.price : null;
    if (busbarPrice !== null) {
      const pctOfBar = atsRow.total_length_mm / 6000;
      const bendCost = pctOfBar * busbarPrice;
      cost += bendCost;
      breakdown.push({ label: "Bending (" + atsRow.total_length_mm + "mm total length)", cost: bendCost });
    } else {
      return { cost: 0, breakdown: [], atsRow, exceedsTable: true };
    }

    if (panelType === "ATS/ATS MDP") {
      cost += atsRow.controller;
      breakdown.push({ label: "Controller", cost: atsRow.controller });
      cost += atsRow.accessories;
      breakdown.push({ label: "Accessories", cost: atsRow.accessories });
    }

    return { cost, breakdown, atsRow, exceedsTable: false };
  }

  // Box Height for ATS/MTS panels with branches uses both main and branch
  // bend clearances around the main and branch breaker blocks.
  // Other box heights use main clearance + main/branch gap + (branch
  // breaker width stacked 2-per-row) + insulator/ground stand allowance
  // + backplate clearance.
  // Box Width = main width + side clearance (both sides) + branch height
  // + lug factor (the matched lug's L dimension, doubled for parallel runs)
  // + the same bending clearance used in Height.
  function computeBoxDimensions() {
    const mainData = resolveRowData(main);
    if (!mainData) return null;

    const clearanceRow = lookupClearance(mainData.at);
    const mainClearance = clearanceRow ? clearanceRow.bending_clearance_mm : null;
    // MCB breakers don't use mech lugs, so their lug factor is 0 (not
    // looked up from the lug table at all).
    const mainLugRow = clearanceRow && mainData.type !== "MCB"
      ? lookupLugDimensionsForAt(mainData.at, clearanceRow)
      : null;
    const mainLugFactor =
      mainData.type === "MCB"
        ? 0
        : mainLugRow
          ? mainLugRow.L * lugFactorMultiplier(mainData.at) * (clearanceRow.parallel_count || 1)
          : null;
    const mainHeight = mainData.height || 0;

    const branchEntries = activeBranches()
      .map((sel) => ({ sel, rowData: resolveRowData(sel) }))
      .filter((x) => x.rowData);
    const branchQty = activeBranches().reduce((sum, sel) => sum + (resolveRowData(sel) ? sel.qty : 0), 0);
    const branchWidth = branchEntries.length ? Math.max(...branchEntries.map((x) => x.rowData.width || 0)) : 0;

    // "Use assembly instead of busbars" (all-MCB panel) uses fixed
    // clearance figures instead of the constants table, since the
    // breakers sit in a pre-built assembly rather than on individually
    // sized busbars.
    const gap = useAssembly ? 70 : CONSTANTS.box_main_branch_gap_mm || 0;
    const groundStand = useAssembly ? 40 : CONSTANTS.box_insulator_ground_stand_mm || 0;
    const backplateClearance = CONSTANTS.box_backplate_clearance_mm || 0;

    // Pairing applies within each identical breaker group; different models
    // cannot share a box row.
    const groupedBranches = branchGroups();
    const branchRows = groupedBranches.reduce((sum, group) => sum + Math.ceil(group.rawQty / 2), 0);
    const branchBlockHeight = groupedBranches.reduce(
      (sum, group) => sum + (group.rowData.width || 0) * Math.ceil(group.rawQty / 2),
      0
    );
    const branchClearance = mainClearance;
    const branchBreakdown = groupedBranches.map((group) => ({
      width: group.rowData.width,
      rows: Math.ceil(group.rawQty / 2),
    }));

    const isEcb = panelType === "ECB";
    const isAts = panelType === "ATS/ATS MDP";
    const isMts = panelType === "MTS/ MTS MDP";
    const isAtsMtsWithBranches = (isAts || isMts) && branchQty > 0;
    const ecbBoxSize = isEcb
      ? lookupEcbBoxDimensions(mainData)
      : null;
    const panelBoxSize = isAts || isMts
      ? lookupPanelBoxDimensions(
          isAts ? ATS_BOX_DIMENSIONS : MTS_BOX_DIMENSIONS,
          mainData.type,
          mainData.frame,
          mainData.poles,
          "frame"
        )
      : null;
    let height;
    if (isAtsMtsWithBranches) {
      height =
        mainClearance !== null && mainLugFactor !== null && branchClearance !== null
          ? mainClearance + mainLugFactor + mainHeight + branchClearance +
            branchBlockHeight + groundStand + backplateClearance
          : null;
    } else if (isEcb || isAts || isMts) {
      height = isEcb
        ? (ecbBoxSize ? ecbBoxSize.three_piece_length : null)
        : (panelBoxSize ? panelBoxSize.length : null);
    } else {
      height =
        mainClearance !== null && mainLugFactor !== null
          ? mainClearance + mainLugFactor + mainHeight + gap + branchBlockHeight + groundStand + backplateClearance
          : null;
    }

    // ---- First/Second branch: which branches set each side's lug
    // factor + clearance (and, for width, each side's physical breaker
    // height). Sorted by AT descending; First = highest AT.
    // If First's own model has 2+ units, it fills BOTH flanks of its own
    // row by itself — Second = First, same model on both sides, since
    // pairing only ever happens within one model and a lower-AT model
    // shouldn't be pulled in while the top model still has a free unit.
    // Otherwise, Second = next-highest AT, UNLESS that one is a lone
    // single unit — then skip down to the next model with 2+ units.
    // If nothing qualifies, reuse First branch's own values for the
    // second side too.
    //
    // This operates on groupedBranches (branchGroups()'s output), not
    // raw branchEntries/selection rows directly: groupedBranches already
    // sums quantity correctly across every selection row of the same
    // brand+model+poles, whereas a selection row's own qty only reflects
    // that one row — e.g. the same breaker added as 10 separate rows of
    // qty 1 each is 10 total units, but each row's own qty is 1.
    // Re-deriving that aggregation here (instead of reusing
    // groupedBranches) previously caused exactly that under-count.
    const sortedGroupsByAt = [...groupedBranches].sort((a, b) => Number(b.rowData.at) - Number(a.rowData.at));
    const firstBranch = sortedGroupsByAt[0] || null;

    let secondBranch = null;
    if (firstBranch && firstBranch.rawQty >= 2) {
      secondBranch = firstBranch;
    } else {
      secondBranch = sortedGroupsByAt[1] || null;
      if (secondBranch) {
        if (secondBranch.rawQty === 1) {
          const replacement = sortedGroupsByAt.slice(2).find((g) => g.rawQty !== 1);
          secondBranch = replacement || firstBranch; // no qualifying branch: reuse First branch's values
        }
      } else {
        secondBranch = firstBranch; // only one branch model selected total
      }
    }

    function sideFactorsFor(entry) {
      if (!entry) return { at: null, lugFactor: null, sideClearance: null, exceeds: false };
      const cRow = lookupClearance(entry.rowData.at);
      if (!cRow) return { at: entry.rowData.at, lugFactor: null, sideClearance: null, exceeds: true };
      // MCB breakers don't use mech lugs, so their lug factor is 0.
      if (entry.rowData.type === "MCB") {
        return { at: entry.rowData.at, lugFactor: 0, sideClearance: cRow.bending_clearance_mm, exceeds: false };
      }
      const lRow = lookupLugDimensionsForAt(entry.rowData.at, cRow);
      const lugFactor = lRow
        ? lRow.L * lugFactorMultiplier(entry.rowData.at) * (cRow.parallel_count || 1)
        : null;
      return { at: entry.rowData.at, lugFactor, sideClearance: cRow.bending_clearance_mm, exceeds: !lRow };
    }

    const side1 = sideFactorsFor(firstBranch);
    const side2 = sideFactorsFor(secondBranch);
    const sidesResolved = side1.lugFactor !== null && side2.lugFactor !== null;

    // Branch height side A: the highest-AT branch's own height.
    // Branch height side B: Second branch's own height, but only if it
    // actually represents a second physical breaker occupying that flank
    // (qty > 1 — whether that's First itself filling both sides, or a
    // different, lower-AT model doing so). The lone-unit fallback case
    // above has no second breaker on that flank, so height stays 0 even
    // though its lug/clearance is still reserved there.
    const heightSideA = firstBranch ? firstBranch.rowData.height || 0 : 0;
    const heightSideBEntry = secondBranch && secondBranch.rawQty > 1 ? secondBranch : null;
    const heightSideB = heightSideBEntry ? heightSideBEntry.rowData.height || 0 : 0;

    const mdpWidth = sidesResolved
      ? mainData.width + heightSideA + heightSideB +
        (side1.lugFactor + side1.sideClearance + MAIN_BRANCH_INTERVAL_MM) +
        (side2.lugFactor + side2.sideClearance + MAIN_BRANCH_INTERVAL_MM)
      : null;
    const panelTableWidth = panelBoxSize ? panelBoxSize.width : null;
    let width;
    if (isEcb) {
      width = ecbBoxSize ? ecbBoxSize.width : null;
    } else if (isAts || isMts) {
      width = isAtsMtsWithBranches
        ? panelTableWidth === null
          ? mdpWidth
          : mdpWidth === null
            ? panelTableWidth
            : Math.max(panelTableWidth, mdpWidth)
        : panelTableWidth;
    } else if (useAssembly) {
      width = 400;
    } else {
      width = mdpWidth;
    }

    // Depth: 150mm by default, 200mm from 315A up, 250mm from 800A up.
    const depth = isEcb || isAts || isMts
      ? (isEcb ? (ecbBoxSize ? ecbBoxSize.depth : null) : (panelBoxSize ? panelBoxSize.depth : null))
      : mainData.at >= 800 ? 250 : mainData.at >= 315 ? 200 : 150;

    return {
      mainClearance, mainLugFactor, mainHeight, gap, branchBlockHeight, branchRows, branchQty, branchWidth,
      isEcb, isAts, isMts, isAtsMtsWithBranches, panelBoxSize,
      branchBreakdown,
      heightSideA, heightSideB, heightSideBEntry,
      groundStand, backplateClearance, clearanceRow, branchClearance,
      branchClearanceAt: mainData.at,
      mainBranchInterval: MAIN_BRANCH_INTERVAL_MM,
      panelTableWidth, mdpWidth,
      mainWidth: mainData.width, height, width, depth,
      assemblyMode: useAssembly,
      firstBranch, secondBranch, side1, side2,
      exceedsTable: isEcb || isAts || isMts
        ? (isEcb
          ? !ecbBoxSize
          : !panelBoxSize ||
            (isAtsMtsWithBranches &&
              (mainClearance === null ||
                mainLugFactor === null ||
                !sidesResolved)))
        : !clearanceRow ||
          (mainData.type !== "MCB" && !mainLugRow) ||
          (!useAssembly && branchEntries.length > 0 && (side1.exceeds || side2.exceeds)),
    };
  }

  // Steel sheet allocation (DXF): the box is fabricated from 4 flat
  // pieces per box:
  //  - Enclosure base: back + left + right sides, bent from one flat
  //    sheet (qty 1), flat pattern (depth + width + depth) x height —
  //    UNLESS that combined flat pattern doesn't fit a sheet in either
  //    orientation, in which case back/left/right fall back to 3
  //    separate flat panels instead (back: width x height, left/right:
  //    depth x height each).
  //  - Top / Bottom: 2 separate flat panels, width x depth each.
  //  - Door / Cover: 1 flat panel, width x height (the same footprint
  //    as the front face).
  //  - Back plate: 1 flat panel, sized 3/4 of the front panel size.
  // Every panel gets a 15mm flange allowance on all 4 edges (30mm added
  // to each flat dimension) before nesting onto 2440x1220 sheets, with a
  // 5mm cutting allowance kept between every pair of nested pieces.
  //
  // Different panel types ARE nested together on the same sheet — e.g.
  // leftover space below a wide Enclosure base panel can still hold a
  // Top/Bottom or Door/Cover panel beside it — using free-rectangle
  // (guillotine) packing: panels are sorted widest-first, each one
  // dropped into the leftmost free rectangle it fits across any sheet
  // opened so far (opening a new sheet only as a last resort), which
  // then splits the unused space into a right-of-piece strip and a
  // below-piece strip spanning the full original rectangle's width — so
  // the full sheet width really is reclaimed below a wide piece, not
  // just that piece's own footprint. This fills left-to-right overall,
  // matching how the CNC head sweeps a portrait-fed sheet. It's a
  // standard, fast approximation for 2D nesting — not a perfect/optimal
  // cut — but tracks real material use far better than dedicating a
  // whole sheet to each panel type.
  // Sheet is handled in portrait orientation on the CNC (1220mm wide,
  // 2440mm tall) — swapping which physical dimension is "width" vs
  // "height" for it is what makes left-to-right packing the natural
  // fill order here.
  const STEEL_SHEET_W = 1220;
  const STEEL_SHEET_H = 2440;
  const STEEL_FLANGE_MM = 15;
  const STEEL_KERF_MM = 5; // gap kept between adjacent nested pieces

  // Returns { sheetCount, placements }. placements is one entry per piece:
  // { sheet, x, y, w, h, label } — sheet is a 0-based sheet index, x/y is
  // the piece's top-left corner within that sheet. Used both for the
  // sheet-count total and to actually draw the layout. `kerf` is the gap
  // reserved after each piece (below it within its column, and to the
  // right of its column) so nested pieces never sit flush against their
  // neighbor.
  // Free-rectangle (guillotine) packing: each sheet tracks a list of
  // unused rectangles. Placing a piece into one of them consumes it and
  // splits the leftover space into up to two new free rectangles:
  //  - a "right" strip, same height as the placed piece, covering the
  //    width left over to its right;
  //  - a "bottom" strip spanning the FULL width of the rectangle that
  //    was split (not just the placed piece's own width), covering the
  //    height left over below it.
  // That full-width bottom strip is what makes this correct where a
  // simpler column/shelf approach isn't: once you move below a wide
  // piece, the entire sheet width below it is genuinely free again, not
  // just the width that piece itself used — so a later, narrower piece
  // can use that full width instead of being wrongly boxed into the
  // first piece's own column. Among every free rectangle a piece fits,
  // the leftmost one is used (tie-broken topmost) to keep the overall
  // fill order left-to-right, matching how the CNC sweeps the sheet.
 function packSheets(pieces, sheetW, sheetH, kerf) {
    if (pieces.length === 0) return { sheetCount: 0, placements: [] };
    const sorted = [...pieces].sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h));
    const sheets = []; // each: array of free rects { x, y, w, h }
    const placements = [];

    function splitFreeRect(freeRects, rect, piece) {
      const rightW = rect.w - piece.w - kerf;
      if (rightW > 0) {
        freeRects.push({ x: rect.x + piece.w + kerf, y: rect.y, w: rightW, h: piece.h });
      }
      const bottomH = rect.h - piece.h - kerf;
      if (bottomH > 0) {
        freeRects.push({ x: rect.x, y: rect.y + piece.h + kerf, w: rect.w, h: bottomH });
      }
    }

    // Tries to place a piece (with specific w and h) into existing sheets
    function tryPlaceWithDimensions(pieceW, pieceH, label) {
      for (let si = 0; si < sheets.length; si++) {
        const freeRects = sheets[si];
        let bestIdx = -1;
        for (let i = 0; i < freeRects.length; i++) {
          const r = freeRects[i];
          if (pieceW > r.w || pieceH > r.h) continue;
          if (bestIdx === -1 || r.x < freeRects[bestIdx].x || (r.x === freeRects[bestIdx].x && r.y < freeRects[bestIdx].y)) {
            bestIdx = i;
          }
        }
        if (bestIdx !== -1) {
          const rect = freeRects[bestIdx];
          placements.push({ sheet: si, x: rect.x, y: rect.y, w: pieceW, h: pieceH, label });
          freeRects.splice(bestIdx, 1);
          splitFreeRect(freeRects, rect, { w: pieceW, h: pieceH });
          return true;
        }
      }
      return false;
    }

   sorted.forEach((piece) => {
      // 1. Try placing in normal orientation on existing sheets
      let placed = tryPlaceWithDimensions(piece.w, piece.h, piece.label);

      // 2. If it didn't fit, try rotating 90 degrees on existing sheets
      if (!placed) {
        placed = tryPlaceWithDimensions(piece.h, piece.w, piece.label + " (Rotated)");
      }

      // 3. If it still doesn't fit anywhere, open a new sheet in normal orientation
      if (!placed) {
        const freeRects = [{ x: 0, y: 0, w: sheetW, h: sheetH }];
        sheets.push(freeRects);
        const rect = freeRects[0];
        placements.push({ sheet: sheets.length - 1, x: rect.x, y: rect.y, w: piece.w, h: piece.h, label: piece.label });
        freeRects.splice(0, 1);
        splitFreeRect(freeRects, rect, piece);
      }
    });

    return { sheetCount: sheets.length, placements };
  }

function computeSteelSheetAllocation(boxData) {
    if (!boxData || boxData.width === null || boxData.height === null || boxData.depth === null) return null;
 
    const W = boxData.width;
    const H = boxData.height;
    const D = boxData.depth;
 
    // Front/back/door footprint: box width x box height, plus flange.
    const frontFlatW = W + STEEL_FLANGE_MM * 2;
    const frontFlatH = H + STEEL_FLANGE_MM * 2;
 
    function fitsSheetEitherWay(flatW, flatH) {
      const fitsNormal = flatW <= STEEL_SHEET_W && flatH <= STEEL_SHEET_H;
      const fitsRotated = flatH <= STEEL_SHEET_W && flatW <= STEEL_SHEET_H;
      return fitsNormal || fitsRotated;
    }
 
    // When a flat panel doesn't fit a sheet on its own, cut it lengthwise
    // into N equal strips instead of excluding it: the longer dimension
    // is divided into N equal segments, and the shorter dimension stays
    // full-size on every strip. Searches upward from minParts (or 2) for
    // the smallest N where each resulting strip actually fits a sheet;
    // returns null if nothing up to 12 parts works.
    function splitLengthwise(flatW, flatH, minParts) {
      const wIsLonger = flatW >= flatH;
      const long = wIsLonger ? flatW : flatH;
      const short = wIsLonger ? flatH : flatW;
      for (let n = Math.max(2, minParts || 2); n <= 12; n++) {
        const segLen = long / n;
        const segFlatW = wIsLonger ? segLen : short;
        const segFlatH = wIsLonger ? short : segLen;
        if (fitsSheetEitherWay(segFlatW, segFlatH)) {
          return { n, flatW: segFlatW, flatH: segFlatH };
        }
      }
      return null;
    }
 
    // Enclosure base: back + left + right sides, bent from one flat
    // sheet into a U-shaped shell — flat pattern unfolds to (left depth
    // + back width + right depth) wide by the box height tall, as a
    // single piece (qty 1). If that doesn't fit a sheet, it's always cut
    // lengthwise into exactly 3 equal strips (dividing the unfolded
    // width into thirds, keeping the full height on each) rather than
    // the natural back/left/right boundaries — simpler welding seams,
    // same idea as splitLengthwise but a fixed 3-way split regardless of
    // how close it already is to fitting.
    const enclosureBaseType = { label: "Enclosure base", flatW: (W + 2 * D) + STEEL_FLANGE_MM * 2, flatH: H + STEEL_FLANGE_MM * 2, qty: 1, minSplitParts: 3 };
    const topBottomType = { label: "Top / Bottom", flatW: W + STEEL_FLANGE_MM * 2, flatH: D + STEEL_FLANGE_MM * 2, qty: 2 };
    // Cover / Door-Cover: same footprint as the front face (box width x
    // box height), not the side footprint. Cable Tray and Gutter use a
    // single flat Cover instead of a hinged Door, but the size is the same.
    const coverType = { label: isTrayOrGutter() ? "Cover" : "Door / Cover", flatW: frontFlatW, flatH: frontFlatH, qty: 1 };
    // Back plate (mounting plate inside the enclosure). Normal panels:
    // sized 3/4 of the front panel. Pull Box: sized to the Cover's own
    // length/width minus 25mm each (so it sits just inside the cover),
    // not the 3/4 rule.
    const backPlateType = panelType === "Pull Box"
      ? { label: "Back plate", flatW: frontFlatW - 25, flatH: frontFlatH - 25, qty: 1 }
      : { label: "Back plate", flatW: frontFlatW * 0.75, flatH: frontFlatH * 0.75, qty: 1 };
 
    let panelTypes;
    if (panelType === "Cable Tray") {
      // Cable tray: just the folded trough (Enclosure base) and its Cover.
      panelTypes = [enclosureBaseType, coverType];
    } else if (panelType === "Gutter") {
      // Wire gutter: Enclosure base + Cover, plus end/top-bottom covers.
      panelTypes = [enclosureBaseType, coverType, topBottomType];
    } else if (panelType === "Pull Box") {
      // Pull box: same as Gutter, plus a Back plate.
      panelTypes = [enclosureBaseType, coverType, topBottomType, backPlateType];
    } else {
      panelTypes = [enclosureBaseType, topBottomType, coverType, backPlateType];
    }
 
    const sheetArea = STEEL_SHEET_W * STEEL_SHEET_H;
    const pieces = [];
    const rows = [];
 
    function orientForPacking(flatW, flatH) {
      // Orient with the smaller side as width — packs tighter into
      // columns than leaving every panel in its "natural" orientation.
      const fitsNormal = flatW <= STEEL_SHEET_W && flatH <= STEEL_SHEET_H;
      const fitsRotated = flatH <= STEEL_SHEET_W && flatW <= STEEL_SHEET_H;
      const w = !fitsRotated || (fitsNormal && flatW <= flatH) ? flatW : flatH;
      const h = !fitsRotated || (fitsNormal && flatW <= flatH) ? flatH : flatW;
      return { w, h };
    }
 
    panelTypes.forEach((p) => {
      if (fitsSheetEitherWay(p.flatW, p.flatH)) {
        const { w, h } = orientForPacking(p.flatW, p.flatH);
        for (let i = 0; i < p.qty; i++) pieces.push({ w, h, label: p.label });
        rows.push({
          label: p.label,
          flatW: Math.round(p.flatW),
          flatH: Math.round(p.flatH),
          qty: p.qty,
          exceedsSheet: false,
          areaPct: (p.flatW * p.flatH * p.qty * 100) / sheetArea,
        });
        return;
      }
 
      const split = splitLengthwise(p.flatW, p.flatH, p.minSplitParts);
      if (split) {
        const label = p.label + " (" + split.n + "-way split)";
        const { w, h } = orientForPacking(split.flatW, split.flatH);
        const totalQty = p.qty * split.n;
        for (let i = 0; i < totalQty; i++) pieces.push({ w, h, label });
        rows.push({
          label,
          flatW: Math.round(split.flatW),
          flatH: Math.round(split.flatH),
          qty: totalQty,
          exceedsSheet: false,
          areaPct: (split.flatW * split.flatH * totalQty * 100) / sheetArea,
        });
        return;
      }
 
      // Genuinely can't be made to fit even split into up to 12 equal
      // lengthwise strips — report as exceeding rather than guessing.
      rows.push({
        label: p.label,
        flatW: Math.round(p.flatW),
        flatH: Math.round(p.flatH),
        qty: p.qty,
        exceedsSheet: true,
        areaPct: (p.flatW * p.flatH * p.qty * 100) / sheetArea,
      });
    });
 
    const exceedsAny = rows.some((r) => r.exceedsSheet);
    const packResult = packSheets(pieces, STEEL_SHEET_W, STEEL_SHEET_H, STEEL_KERF_MM);
    const totalSheets = packResult.sheetCount; // actual packed count — what the diagram draws
    const totalSheetsWithSafety = totalSheets > 0 ? totalSheets + 1 : 0; // +1 safety margin, display only
 
    // Box price from material area, not sheet count: sum every piece's
    // own flat area (skipping rows that exceed a sheet even after
    // splitting, same as the diagram/packing already do), pad it for
    // cutting/scrap loss, then price it as a fraction of one sheet
    // against the user's per-sheet rate.
    const rawAreaTotal = rows.reduce((sum, r) => sum + (r.exceedsSheet ? 0 : r.flatW * r.flatH * r.qty), 0);
    const lossFactor = 1 + (materialLossPct || 0) / 100;
    const adjustedAreaTotal = rawAreaTotal * lossFactor;
    const areaFractionOfSheet = adjustedAreaTotal / sheetArea;
    const computedBoxPrice = areaFractionOfSheet * steelSheetPrice;
    
    return {
      rows,
      totalSheets,
      totalSheetsWithSafety,
      exceedsAny,
      sheetW: STEEL_SHEET_W,
      sheetH: STEEL_SHEET_H,
      flange: STEEL_FLANGE_MM,
      kerf: STEEL_KERF_MM,
      placements: packResult.placements,
      rawAreaTotal,
      materialLossPct,
      adjustedAreaTotal,
      areaFractionOfSheet,
      steelSheetPrice,
      computedBoxPrice,
    };
  }

  // Laser cut cost: an inferred stand-in formula, (W+H+D) x rate — not a
  // validated physical cutting-length model. Blank/null until all three
  // box dimensions exist.
  function computeLaserCutCost(boxDimensions) {
    if (!boxDimensions || boxDimensions.width == null || boxDimensions.height == null || boxDimensions.depth == null) return null;
    if (laserMode === "flat") return laserFlat;
    const combined = boxDimensions.width + boxDimensions.height + boxDimensions.depth;
    return combined * laserRate;
  }

  // Powder coating cost: surface area (the same "actual parts" area used
  // for steel sheet pricing, in m^2) x rate, rounded to 2 decimals.
  function computePowderCoatingCost(steelSheets) {
    if (!steelSheets) return null;
    if (powderMode === "flat") return powderFlat;
    const areaM2 = steelSheets.rawAreaTotal / 1000000;
    return Math.round(areaM2 * powderCoatRate * 100) / 100;
  }

  // Labor cost: per-enclosure flat rate by default; blank until the
  // required dimensions exist (mirrors the other two costs above). A
  // per-hour mode is also supported (hours x hourly rate) for later.
  function computeLaborCost(boxDimensions) {
    if (!boxDimensions || boxDimensions.width == null || boxDimensions.height == null || boxDimensions.depth == null) return null;
    if (laborMode === "perHour") return laborHours * laborRatePerHour;
    return laborRatePerUnit;
  }

  // Busbar cuts needed for a group of N identical breakers, each with
  // `poles` phases. Pairing shares one cut per phase between 2 breakers;
  // an odd one out still needs its own cut per phase.
  function cutsForGroup(rawQty, poles) {
    return Math.ceil(rawQty / 2) * poles;
  }

  // Group identical branch selections by breaker + pole (brand+model+poles)
  // — spares included, since a spare position still occupies busbar space.
  // AT is deliberately NOT part of the key: pairing is about the physical
  // breaker footprint, which is the same across AT ratings for a given
  // model, so a 40AT and a 32AT unit of the same model still share a cut.
  // The group keeps the highest AT seen for busbar sizing, since a shared
  // cut needs to be rated for the larger of the two.
  function branchGroups() {
    const groups = {};
    activeBranches().forEach((sel) => {
      const rowData = resolveRowData(sel);
      if (!rowData) return;
      const key = [sel.brand, sel.model, sel.poles].join("|");
      if (!groups[key]) groups[key] = { rowData, rawQty: 0 };
      groups[key].rawQty += sel.qty;
      if (Number(rowData.at) > Number(groups[key].rowData.at)) {
        groups[key].rowData = rowData;
      }
    });
    return Object.values(groups).map((g) => ({
      rowData: g.rowData,
      rawQty: g.rawQty,
      cuts: cutsForGroup(g.rawQty, g.rowData.poles),
    }));
  }

  function anyBranchAtOrAbove(threshold) {
    return activeBranches().some((sel) => {
      const rowData = resolveRowData(sel);
      return rowData && Number(rowData.at) >= threshold;
    });
  }

  // ---- Assembly (alternative to busbars for all-MCB panels) ----
  function assemblyEligible() {
    const mainData = resolveRowData(main);
    if (!mainData) return false;
    if (mainData.poles !== 2 && mainData.poles !== 3) return false;
    const resolvedBranches = activeBranches()
      .map((sel) => resolveRowData(sel))
      .filter(Boolean);
    if (resolvedBranches.length === 0) return false;
    return resolvedBranches.every((r) => r.type === "MCB");
  }

  function computeAssembly() {
    const mainData = resolveRowData(main);
    if (!mainData || !assemblyEligible()) return null;

    const table = mainData.poles === 2 ? ASSEMBLIES["2P"] : ASSEMBLIES["3P"];

    let totalWays = 0;
    activeBranches().forEach((sel) => {
      const rowData = resolveRowData(sel);
      if (!rowData) return;
      totalWays += sel.qty * rowData.poles;
    });

    const sorted = [...table].sort((a, b) => a.ways - b.ways);
    const match = sorted.find((row) => row.ways >= totalWays) || null;

    return {
      poles: mainData.poles,
      totalWays,
      match,
      cost: match ? match.price : null,
      overCapacity: !match,
    };
  }

  // Lug run: busbar extensions that carry the main breaker's larger or double
  // lugs. Length = lug L x 1.5 x poles x sides. ECB, ATS and MTS extend both the
  // line and load side (x2). An MDP only extends the line side (x1), because its
  // load side already runs into the branch busbar.
  const LUG_RUN_MIN_AT = 315;
  const LUG_RUN_SIDES = { "ECB": 2, "ATS/ATS MDP": 2, "MTS/ MTS MDP": 2, "MDP": 1 };

  function branchHorizontalLength(poles) {
    const map = { 1: 180, 2: 230, 3: 250 };
    return map[poles] || 250;
  }

  function computeMainBusbar() {
    const mainData = resolveRowData(main);
    if (!mainData) return null;
    const groups = branchGroups();

    // bucket busbar cuts by width. Raw quantities are combined into their
    // width bucket FIRST, then paired once per bucket — otherwise breakers
    // that are the same physical width but fall into different groups
    // (different AT, model, etc.) each get rounded up to a pair separately,
    // overcounting cuts instead of pairing across the combined quantity.
    const widthRawQty = {};
    groups.forEach((g) => {
      const w = g.rowData.width;
      if (w === null || w === undefined) return;
      widthRawQty[w] = (widthRawQty[w] || 0) + g.rawQty;
    });
    const widthBuckets = {};
    Object.entries(widthRawQty).forEach(([w, rawQty]) => {
      // Main busbar cuts represent breaker positions: each pair shares one
      // position, independent of the breaker's pole count or rating.
      widthBuckets[w] = Math.ceil(rawQty / 2);
    });

    let sumLengths = 0;
    let breakdown = Object.entries(widthBuckets).map(([width, cuts]) => {
      const totalLength = parseFloat(width) * cuts;
      sumLengths += totalLength;
      return { width: parseFloat(width), cuts, totalLength };
    });

    const mainBend = CONSTANTS.main_bend_mm || 0;
    const excessBend = CONSTANTS.excess_bend_mm || 0;
    const poles = mainData.poles;
    const lugSides = LUG_RUN_SIDES[panelType] || 0;
    const lugRunApplies = lugSides > 0 && Number(mainData.at) >= LUG_RUN_MIN_AT;
    const lugDims = lugRunApplies ? lookupLugDimensionsForAt(mainData.at, lookupClearance(mainData.at)) : null;
    const lugRunLength = lugDims ? Number(lugDims.L) * 1.5 * poles * lugSides : 0;
    const lugRunMissing = lugRunApplies && !lugDims;
    // Bends belong to the main feed connecting to the branch busbar, so
    // they only apply once there's actually a branch busbar to bend
    // toward. With no branches selected, there's nothing to bend to.
    const hasBranches = groups.length > 0;
    // Cut lengths + both bend allowances are summed FIRST, then that
    // combined length is multiplied by pole count (each pole needs its
    // own full run). The lug run already includes its own pole count, so it
    // is added afterwards.
    const preMultiply = sumLengths + (hasBranches ? mainBend + excessBend : 0);
    const polesLength = preMultiply * poles;
    const totalLength = polesLength + lugRunLength;

    const BAR_LENGTH = 6000;
    const pctOfBar = totalLength / BAR_LENGTH;
    const busbar = lookupBusbar(mainData.type, mainData.at);
    const busbarPrice = busbar ? busbar.price : null;
    let cost = busbarPrice !== null ? pctOfBar * busbarPrice : null;

    const surcharge = anyBranchAtOrAbove(315);
    if (cost !== null && surcharge) cost *= 1.3;

    return {
      poles, sumLengths, mainBend, excessBend, preMultiply, totalLength, breakdown, hasBranches,
      polesLength, lugRunLength, lugSides, lugRunL: lugDims ? Number(lugDims.L) : null, lugRunMissing,
      ecbBusbarLength: lugRunLength,
      pctOfBar, busbarPrice, busbarNeeded: busbar ? busbar.needed : null,
      busbarSpec: busbarSpecText(busbar, mainData.at),
      cost, surcharge, exceedsTable: !busbar,
    };
  }

  function computeBranchBusbar() {
    const mainData = resolveRowData(main);
    if (!mainData) return null;
    const groups = branchGroups();
    const poles = mainData.poles;
    const HORIZONTAL_LENGTH = branchHorizontalLength(poles);

    // bucket busbar cuts by (type, at) — this is about which physical bar
    // stock gets bought/cut, which multiple breaker models can share.
    // Track the contributing model name(s) per bucket purely for display,
    // since AT alone can be misleading when a bucket merges a mixed-AT
    // group (shared cut sized off the group's highest AT).
    const buckets = {};
    groups.forEach((g) => {
      const key = g.rowData.type + "|" + g.rowData.at;
      if (!buckets[key]) buckets[key] = { type: g.rowData.type, at: g.rowData.at, cuts: 0, models: [] };
      buckets[key].cuts += g.cuts;
      const modelLabel = g.rowData.model || g.rowData.brand + " " + g.rowData.model;
      if (!buckets[key].models.includes(modelLabel)) buckets[key].models.push(modelLabel);
    });

    const rows = Object.values(buckets).map((b) => {
      const totalLength = HORIZONTAL_LENGTH * b.cuts;
      const busbar = lookupBusbar(b.type, b.at);
      return {
        type: b.type,
        at: b.at,
        models: b.models,
        cuts: b.cuts,
        totalLength,
        busbarPrice: busbar ? busbar.price : null,
        busbarNeeded: busbar ? busbar.needed : null,
        busbarSpec: busbarSpecText(busbar, b.at),
        exceedsTable: !busbar,
      };
    });

    const BAR_LENGTH = 6000;
    let cost = 0;
    let exceedsCount = 0;
    rows.forEach((r) => {
      r.pctOfLength = r.totalLength / BAR_LENGTH;
      r.finalPrice = r.busbarPrice !== null ? r.pctOfLength * r.busbarPrice : null;
      if (r.finalPrice !== null) cost += r.finalPrice;
      if (r.exceedsTable) exceedsCount += r.cuts;
    });

    const surcharge = anyBranchAtOrAbove(315);
    if (surcharge) cost *= 2;

    return { poles, rows, cost, surcharge, exceedsCount };
  }

  function parsePrice(raw) {
    if (!raw || /no price/i.test(raw)) return null;
    const n = parseFloat(String(raw).replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  }

  function formatMoney(n) {
    return n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function emptyRow() {
    return { brand: "", at: "", poles: "", model: "", qty: 1, spare: false, space: false };
  }

  function filteredRows(sel, excludeField) {
    return BREAKERS.filter((r) =>
      FIELD_ORDER.every((f) => {
        if (f === excludeField) return true;
        if (!sel[f]) return true;
        return String(r[f]) === String(sel[f]);
      })
    );
  }

  function optionsFor(field, sel) {
    const rows = filteredRows(sel, field);
    const vals = Array.from(new Set(rows.map((r) => r[field])));
    if (field === "at" || field === "poles") {
      return vals.sort((a, b) => a - b);
    }
    return vals.sort();
  }

  function resolveRowData(sel) {
    if (!sel.brand || !sel.at || !sel.poles || !sel.model) return null;
    return (
      BREAKERS.find(
        (r) =>
          r.brand === sel.brand &&
          String(r.at) === String(sel.at) &&
          String(r.poles) === String(sel.poles) &&
          r.model === sel.model
      ) || null
    );
  }

  function neutralBarRecommended() {
    return (
      supplyVoltage === 400 ||
      activeBranches().some((sel) => {
        const rowData = resolveRowData(sel);
        return rowData && Number(rowData.poles) === 1;
      })
    );
  }

  // ---- State ----
  let main = emptyRow();
  let branches = [emptyRow()];
  let useAssembly = false;
  let mainLugMultiplier = 1;
  let panelType = "MDP";
  // Cable Tray / Gutter: no breakers, dimensions entered directly.
  let trayLength = 0;
  let trayWidth = 0;
  let trayHeight = 0;
  let busbarGutter = false; // Gutter-only: whether to add busbars
  let busbarGutterKey = ""; // "type|at" identifying a row in BUSBARS
  let busbarGutterLength = 0; // mm
  let busbarGutterQty = 1;
  let insulatorSupportPrice = 250; // per-unit price; 2 supports added per busbar

  function isTrayOrGutter() {
    return panelType === "Cable Tray" || panelType === "Gutter" || panelType === "Pull Box";
  }

  function applyBoxPricingDefaults(type) {
    const defaults = BOX_PRICING.find((row) => row.panel_type === type);
    if (!defaults) {
      console.error("No box pricing defaults found for box type.", type);
      return;
    }

    function numberOr(value, fallback) {
      const number = Number(value);
      return Number.isFinite(number) && number >= 0 ? number : fallback;
    }

    materialLossPct = numberOr(defaults.material_loss_pct, 20);
    laserMode = defaults.laser_mode === "flat" ? "flat" : "rate";
    laserRate = numberOr(defaults.laser_rate, 0.168);
    laserFlat = numberOr(defaults.laser_flat, 0);
    powderMode = defaults.powder_mode === "flat" ? "flat" : "rate";
    powderCoatRate = numberOr(defaults.powder_rate, 300);
    powderFlat = numberOr(defaults.powder_flat, 0);
    laborMode = defaults.labor_mode === "perHour" ? "perHour" : "perUnit";
    laborRatePerUnit = numberOr(defaults.labor_rate_per_unit, 150);
    laborHours = numberOr(defaults.labor_hours, 0);
    laborRatePerHour = numberOr(defaults.labor_rate_per_hour, 0);
    boxPrice = numberOr(defaults.other_price, 0);
    boxSafetyFactor = loadBoxSafetyFactor(type, numberOr(defaults.safety_factor, DEFAULT_BOX_SAFETY_FACTOR));
  }

  let supplyVoltage = 230;
  let needsNeutralBar = false;
  let neutralBarManual = false; // true once the user ticks/unticks the neutral bar themselves
  let busbarSourceMode = "custom"; // "custom" (size/AT-based) | "inStock" (branch-count based)
  let showSteelSheetDiagram = false;
  let profitMode = "percent"; // "percent" | "flat"
  let profitValue = 0;
  let discountMode = "percent"; // "percent" | "flat"
  let discountValue = 0;
  let mountingType = "SURFACE MOUNTED";
  let nemaRating = "NEMA-1";
  let giGauge = "16";
  let poItemName = "PANEL BOARD";
  let poSaveMessage = "";
  let poConfirmingIncomplete = false; // true while the "estimate is incomplete" prompt is open
  let boxPrice = 0;
  let boxSafetyFactor = DEFAULT_BOX_SAFETY_FACTOR;
  let steelSheetPrice = DEFAULT_STEEL_SHEET_PRICE; // user-editable price per full 2440x1220 sheet
  let materialLossPct = 20; // 15-25% typical range for cutting/scrap loss

  // Laser cut cost: (W + H + D) x rate. This is an inferred stand-in for
  // an actual cutting-length model — not a validated physical formula.
  // Swap it out once real cutting perimeter, hole count, piercing time,
  // or machine time figures become available.
  let laserRate = 0.168; // php per mm of combined W+H+D
  let laserMode = "rate"; // "rate" (php/mm) | "flat" (php entered directly)
  let laserFlat = 0;

  // Powder coating cost: surface area (m^2) x rate. Surface area reuses
  // the same "actual parts" area already computed for steel sheet
  // pricing (rawAreaTotal), so the coating basis matches what's really
  // being fabricated and coated, not a generic box-surface estimate.
  let powderCoatRate = 300; // php per m^2
  let powderMode = "rate"; // "rate" (php/m^2) | "flat" (php entered directly)
  let powderFlat = 0;

  // Labor cost: flat per-enclosure rate by default. laborMode can switch
  // to "perHour" (hours x hourly rate) once that's wanted instead.
  let laborMode = "perUnit"; // "perUnit" | "perHour"
  let laborRatePerUnit = 150; // php per enclosure
  let laborHours = 0;
  let laborRatePerHour = 0;

  function updateSelection(row, field, value) {
    const next = { ...row, [field]: value };
    const idx = FIELD_ORDER.indexOf(field);
    FIELD_ORDER.slice(idx + 1).forEach((f) => {
      next[f] = "";
    });
    return next;
  }

  // ---- Rendering ----
  const app = document.getElementById("builder-app");

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (k === "class") node.className = v;
        else if (k === "html") node.innerHTML = v;
        else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
        else if (v !== undefined && v !== null) node.setAttribute(k, v);
      });
    }
    (children || []).forEach((c) => {
      if (c === null || c === undefined) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function selectField({ value, options, labelFn, disabled, onChange, dataLabel }) {
    const select = el(
      "select",
      {
        disabled: disabled ? "disabled" : undefined,
        onchange: (e) => onChange(e.target.value),
      },
      [el("option", { value: "" }, [disabled ? "—" : "Select"])].concat(
        options.map((opt) =>
          el(
            "option",
            { value: String(opt), selected: String(opt) === String(value) ? "selected" : undefined },
            [labelFn ? labelFn(opt) : String(opt)]
          )
        )
      )
    );
    const wrap = el("div", { class: "field data" }, [select]);
    const td = el("td", dataLabel ? { "data-label": dataLabel } : {}, [wrap]);
    return td;
  }

  function renderBreakerRow(sel, onChange, opts) {
    const { circuitNo, onRemove, onDuplicate } = opts || {};
    const brandOpts = optionsFor("brand", sel);
    const atOpts = optionsFor("at", sel);
    const polesOpts = optionsFor("poles", sel);
    const modelOpts = optionsFor("model", sel);
    const rowData = resolveRowData(sel);
    const price = rowData ? parsePrice(rowData.price) : null;
    const subtotal = price !== null ? price * sel.qty : null;

    const tr = el("tr", { class: sel.brand && !rowData ? "incomplete" : undefined, title: sel.brand && !rowData ? "Finish choosing AT, poles and model" : undefined }, []);

    if (circuitNo !== undefined) {
      tr.appendChild(el("td", { class: "ckt" }, [String(circuitNo).padStart(2, "0")]));
    }

    tr.appendChild(
      selectField({
        value: sel.brand,
        options: brandOpts,
        dataLabel: "Brand",
        onChange: (v) => onChange(updateSelection(sel, "brand", v)),
      })
    );
    tr.appendChild(
      selectField({
        value: sel.at,
        options: atOpts,
        disabled: !sel.brand,
        labelFn: (v) => v + "A",
        dataLabel: "AT",
        onChange: (v) => onChange(updateSelection(sel, "at", v)),
      })
    );
    tr.appendChild(
      selectField({
        value: sel.poles,
        options: polesOpts,
        disabled: !sel.at,
        labelFn: (v) => v + "P",
        dataLabel: "Poles",
        onChange: (v) => onChange(updateSelection(sel, "poles", v)),
      })
    );
    tr.appendChild(
      selectField({
        value: sel.model,
        options: modelOpts,
        disabled: !sel.poles,
        dataLabel: "Model",
        onChange: (v) => onChange(updateSelection(sel, "model", v)),
      })
    );

    if (opts && opts.showSpare) {
      const spareCheckbox = el("input", {
        type: "checkbox",
        checked: sel.spare ? "checked" : undefined,
        onchange: (e) => onChange({ ...sel, spare: e.target.checked, space: e.target.checked ? false : !!sel.space }),
      });
      const spareTd = el("td", { "data-label": "Spare", class: "spare-cell" }, [spareCheckbox]);
      tr.appendChild(spareTd);
      // SPACE = empty slot reserved on the busbar: no breaker, no mech/ground lugs.
      const spaceCheckbox = el("input", {
        type: "checkbox",
        checked: sel.space ? "checked" : undefined,
        onchange: (e) => onChange({ ...sel, space: e.target.checked, spare: e.target.checked ? false : !!sel.spare }),
      });
      const spaceTd = el("td", { "data-label": "Space", class: "spare-cell" }, [spaceCheckbox]);
      tr.appendChild(spaceTd);
    }

    const qtyInput = el("input", {
      type: "number",
      min: "1",
      value: sel.qty,
      // Do not rerender while the field is being edited; replacing the input
      // on every keystroke causes focus and scroll position to jump.
      onchange: (e) => {
        const parsed = parseInt(e.target.value, 10);
        onChange({ ...sel, qty: Number.isFinite(parsed) ? Math.max(1, parsed) : 1 });
      },
    });
    const qtyTd = el("td", { "data-label": "Qty", class: "field" }, [qtyInput]);

    const priceSpan = el(
      "span",
      { class: "price-cell " + (rowData ? (sel.spare || sel.space ? "" : price !== null ? "" : "quote") : "empty") },
      [rowData ? (sel.space ? "space" : sel.spare ? "spare" : price !== null ? formatMoney(subtotal) : "quote") : "—"]
    );
    const priceTd = el("td", { class: "price-row", "data-label": "" }, [
      el("span", { class: "mobile-only-label", style: "display:none" }, []),
      priceSpan,
    ]);

    tr.appendChild(qtyTd);
    tr.appendChild(priceTd);

    if (onRemove) {
      const btn = el(
        "button",
        {
          class: "remove-btn",
          "aria-label": "Remove row",
          onclick: onRemove,
        },
        [trashIcon()]
      );
      const dup = onDuplicate
        ? el("button", { class: "remove-btn dup-btn", "aria-label": "Duplicate row", title: "Duplicate this circuit", onclick: onDuplicate }, ["\u29C9"])
        : null;
      tr.appendChild(el("td", { class: "actions" }, [dup, btn]));
    }

    return tr;
  }

  function renderMainBusbarBlock(data) {
    if (!data) {
      return el("div", { class: "busbar-block" }, [
        el("div", { class: "busbar-block-title" }, ["Main busbar (vertical bend)"]),
        el("div", { class: "busbar-empty" }, ["Select a main breaker to calculate."]),
      ]);
    }
    const rows = data.breakdown.map((b) =>
      el("div", { class: "busbar-line" }, [
        el("span", {}, [
          b.label ? b.label : b.width + "mm \u00d7 " + b.cuts,
        ]),
        el("span", { class: "mono" }, [Math.round(b.totalLength * 10) / 10 + "mm"]),
      ])
    );
    return el("div", { class: "busbar-block" }, [
      el("div", { class: "busbar-block-title" }, ["Main busbar (vertical bend)"]),
      el(
        "div",
        { class: "busbar-lines" },
        data.hasBranches
          ? [
              el("div", { class: "busbar-line" }, [
                el("span", {}, ["Main bend"]),
                el("span", { class: "mono" }, [data.mainBend + "mm"]),
              ]),
            ]
              .concat(rows)
              .concat([
                el("div", { class: "busbar-line" }, [
                  el("span", {}, ["Excess bend"]),
                  el("span", { class: "mono" }, [data.excessBend + "mm"]),
                ]),
                el("div", { class: "busbar-subtotal" }, [
                  el("span", {}, ["Subtotal"]),
                  el("span", { class: "mono" }, [Math.round(data.preMultiply) + "mm"]),
                ]),
              ])
          : rows.concat([
              el("div", { class: "busbar-empty" }, ["No branches selected \u2014 bend allowance not applied."]),
            ])
      ),
      data.lugRunLength
        ? el("div", {}, [
            data.polesLength > 0
              ? el("div", { class: "busbar-line" }, [
                  el("span", {}, ["\u00d7 " + data.poles + " poles"]),
                  el("span", { class: "mono" }, [Math.round(data.polesLength) + "mm"]),
                ])
              : null,
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Lug run (" + data.lugRunL + " \u00d7 1.5 \u00d7 " + data.poles + " \u00d7 " + data.lugSides + ")"]),
              el("span", { class: "mono" }, [Math.round(data.lugRunLength * 10) / 10 + "mm"]),
            ]),
            el("div", { class: "busbar-total" }, [
              el("span", {}, ["Total length"]),
              el("span", { class: "mono" }, [Math.round(data.totalLength) + "mm total"]),
            ]),
          ])
        : el("div", { class: "busbar-total" }, [
            el("span", {}, ["\u00d7 " + data.poles + " poles"]),
            el("span", { class: "mono" }, [Math.round(data.totalLength) + "mm total"]),
          ]),
      el("div", { class: "busbar-total" }, [
        el("span", {}, ["Main busbar cost", specSpan(data.busbarSpec)]),
        el("span", { class: "mono" }, [
          data.cost !== null ? "\u20B1" + formatMoney(data.cost) : "no rate for this AT",
        ]),
      ]),
      data.exceedsTable
        ? el("div", { class: "warn" }, ["Main breaker's AT exceeds the busbar table \u2014 needs a manual quote."])
        : null,
    ]);
  }

  function renderBranchBusbarBlock(data) {
    if (!data) {
      return el("div", { class: "busbar-block" }, [
        el("div", { class: "busbar-block-title" }, ["Branch busbar (horizontal bend)"]),
        el("div", { class: "busbar-empty" }, ["Select a main breaker to calculate."]),
      ]);
    }
    const rows = data.rows.map((r) =>
      el("div", { class: "busbar-line" }, [
        el("span", {}, [r.models.join(" / ") + " \u00d7 " + r.cuts, specSpan(r.busbarSpec)]),
        el("span", { class: "mono" }, [
          r.finalPrice !== null ? formatMoney(r.finalPrice) : "no rate",
        ]),
      ])
    );
    return el("div", { class: "busbar-block" }, [
      el("div", { class: "busbar-block-title" }, ["Branch busbar (horizontal bend)"]),
      el(
        "div",
        { class: "busbar-lines" },
        rows.length ? rows : [el("div", { class: "busbar-empty" }, ["No branch breakers selected."])]
      ),
      el("div", { class: "busbar-total" }, [
        el("span", {}, ["Branch busbar cost"]),
        el("span", { class: "mono" }, ["\u20B1" + formatMoney(data.cost)]),
      ]),
      data.exceedsCount > 0
        ? el("div", { class: "warn" }, [
            data.exceedsCount +
              " branch cut" +
              (data.exceedsCount !== 1 ? "s" : "") +
              " exceed" +
              (data.exceedsCount !== 1 ? "" : "s") +
              " the busbar table \u2014 needs a manual quote.",
          ])
        : null,
    ]);
  }

  function renderAssemblyBlock(data) {
    return el("div", { class: "card assembly-card" }, [
      el("div", { class: "busbar-block" }, [
        el("div", { class: "busbar-block-title" }, [data.poles + "P assembly"]),
        el("div", { class: "busbar-lines" }, [
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Total ways needed (qty \u00d7 poles)"]),
            el("span", { class: "mono" }, [String(data.totalWays)]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Matched assembly"]),
            el("span", { class: "mono" }, [
              data.match ? data.match.model + " (" + data.match.ways + " ways)" : "none \u2014 exceeds capacity",
            ]),
          ]),
        ]),
        el("div", { class: "busbar-total" }, [
          el("span", {}, ["Assembly price (replaces busbars)"]),
          el("span", { class: "mono" }, [
            data.cost !== null ? "\u20B1" + formatMoney(data.cost) : "no match found",
          ]),
        ]),
      ]),
    ]);
  }

  // "MGLA-350 \u00b7 \u20B1250 per set \u00b7 for 315A, 320A breakers" under a lug line.
  function lugSpecText(b, unit) {
    const parts = [];
    if (b.catNo) parts.push(b.catNo);
    if (b.unitPrice !== undefined && b.unitPrice !== null) parts.push("\u20B1" + formatMoney(b.unitPrice) + " per " + unit);
    const ats = (b.ats || []).slice().sort((x, y) => x - y);
    if (ats.some((a) => a !== Number(b.ampereTrip))) parts.push("for " + ats.join(", ") + "A breaker" + (ats.length === 1 ? "" : "s"));
    return parts.join(" \u00b7 ");
  }

  function specSpan(text) {
    return text ? el("span", { class: "price-spec" }, [text]) : null;
  }

  function renderMechLugsBlock(data, title, extraControl) {
    const rows = data.breakdown.map((b) =>
      el("div", { class: "busbar-line" }, [
        el("span", {}, [b.ampereTrip + "A \u00d7 " + b.sets + " (" + b.size + ")", specSpan(lugSpecText(b, "set"))]),
        el("span", { class: "mono" }, [formatMoney(b.cost)]),
      ])
    );
    return el("div", { class: "card" }, [
      el("div", { class: "busbar-block" }, [
        el("div", { class: "busbar-block-title" }, [title]),
        extraControl || null,
        el(
          "div",
          { class: "busbar-lines" },
          rows.length ? rows : [el("div", { class: "busbar-empty" }, ["No breakers selected."])]
        ),
        el("div", { class: "busbar-total" }, [
          el("span", {}, ["Total"]),
          el("span", { class: "mono" }, ["\u20B1" + formatMoney(data.cost)]),
        ]),
      ]),
    ]);
  }

  function mainLugMultiplierControl() {
    return el("label", { class: "assembly-toggle-label", style: "margin-bottom:10px;" }, [
      el("span", {}, ["Lug sets \u00d7"]),
      el(
        "select",
        {
          style: "width:auto;margin-left:8px;",
          onchange: (e) => {
            mainLugMultiplier = parseInt(e.target.value, 10);
            render();
          },
        },
        [1, 2, 3].map((n) =>
          el(
            "option",
            { value: String(n), selected: n === mainLugMultiplier ? "selected" : undefined },
            [n + "\u00d7"]
          )
        )
      ),
    ]);
  }

  function renderGroundLugsBlock(data) {
    const rows = data.breakdown.map((b) =>
      el("div", { class: "busbar-line" }, [
        el("span", {}, [b.ampereTrip + "A \u00d7 " + b.qty + " (" + b.size + ")", specSpan(lugSpecText(b, "lug"))]),
        el("span", { class: "mono" }, [formatMoney(b.cost)]),
      ])
    );
    return el("div", { class: "card" }, [
      el("div", { class: "busbar-block" }, [
        el("div", { class: "busbar-block-title" }, ["Ground lugs"]),
        el(
          "div",
          { class: "busbar-lines" },
          rows.length ? rows : [el("div", { class: "busbar-empty" }, ["No breakers selected."])]
        ),
        el("div", { class: "busbar-total" }, [
          el("span", {}, ["Total"]),
          el("span", { class: "mono" }, ["\u20B1" + formatMoney(data.cost)]),
        ]),
      ]),
    ]);
  }

  function renderGroundBusbarBlock(data) {
    if (!data) {
      return el("div", { class: "card" }, [
        el("div", { class: "busbar-block" }, [
          el("div", { class: "busbar-block-title" }, ["Ground busbar"]),
          el("div", { class: "busbar-empty" }, ["Select a main breaker to calculate."]),
        ]),
      ]);
    }
    const lines = data.source === "inStock"
      ? [
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Branch count"]),
            el("span", { class: "mono" }, [String(data.branchCount)]),
          ]),
        ]
      : data.widthMethod === "lugWidth"
        ? [
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Width method"]),
              el("span", { class: "mono" }, ["Lug-width total (>250mm)"]),
            ]),
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Lug widths summed"]),
              el("span", { class: "mono" }, [data.lugWidthTotal.count + " lugs, " + Math.round(data.lugWidthTotal.totalWidth) + "mm"]),
            ]),
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Busbar width"]),
              el("span", { class: "mono" }, [Math.round(data.standardLength) + "mm (+50mm allowance)"]),
            ]),
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Busbar used"]),
              el("span", { class: "mono" }, [data.busbarSpec || data.busbarNeeded || "\u2014"]),
            ]),
          ]
        : [
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Standard length"]),
              el("span", { class: "mono" }, [data.standardLength + "mm"]),
            ]),
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Busbar used"]),
              el("span", { class: "mono" }, [data.busbarSpec || data.busbarNeeded || "\u2014"]),
            ]),
          ];
    return el("div", { class: "card" }, [
      el("div", { class: "busbar-block" }, [
        el("div", { class: "busbar-block-title" }, ["Ground busbar"]),
        el("div", { class: "busbar-lines" }, lines),
        el("div", { class: "busbar-total" }, [
          el("span", {}, ["Ground busbar cost"]),
          el("span", { class: "mono" }, [
            data.cost !== null
              ? "\u20B1" + formatMoney(data.cost)
              : data.source === "inStock"
                ? "no rate for this branch count"
                : "no rate for this AT",
          ]),
        ]),
        data.exceedsTable
          ? el("div", { class: "warn" }, [
              data.source === "inStock"
                ? "Branch count exceeds the grounding busbars table \u2014 Use other option."
                : "Main breaker's AT exceeds the busbar table \u2014 use other option.",
            ])
          : null,
        data.widthMethod === "lugWidth" && (data.lugWidthTotal.missing > 0 || data.lugWidthTotal.flagged > 0)
          ? el("div", { class: "warn" }, [
              data.lugWidthTotal.missing > 0
                ? data.lugWidthTotal.missing + " breaker(s) have no resolvable connection lug \u2014 excluded from the width total, needs manual review. "
                : "",
              data.lugWidthTotal.flagged > 0
                ? data.lugWidthTotal.flagged + " breaker(s) already use the smallest available lug size (no size smaller exists) \u2014 excluded from the width total, needs manual review."
                : "",
            ])
          : null,
      ]),
    ]);
  }

  function renderNeutralBusbarBlock(data) {
    if (!data.enabled) {
      return el("div", { class: "card" }, [
        el("div", { class: "busbar-block" }, [
          el("div", { class: "busbar-block-title" }, ["Neutral busbar"]),
        ]),
      ]);
    }
    const lines = data.source === "inStock"
      ? [
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Branch count"]),
            el("span", { class: "mono" }, [String(data.branchCount)]),
          ]),
        ]
      : data.widthMethod === "lugWidth"
        ? [
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Width method"]),
              el("span", { class: "mono" }, ["Lug-width total (>250mm)"]),
            ]),
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Lug widths summed"]),
              el("span", { class: "mono" }, [data.lugWidthTotal.count + " lugs, " + Math.round(data.lugWidthTotal.totalWidth) + "mm"]),
            ]),
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Busbar width"]),
              el("span", { class: "mono" }, [Math.round(data.standardLength) + "mm (+50mm allowance)"]),
            ]),
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Busbar used"]),
              el("span", { class: "mono" }, [data.busbarSpec || data.busbarNeeded || "\u2014"]),
            ]),
          ]
        : [
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Standard length"]),
              el("span", { class: "mono" }, [data.standardLength + "mm"]),
            ]),
            el("div", { class: "busbar-line" }, [
              el("span", {}, ["Busbar used"]),
              el("span", { class: "mono" }, [data.busbarSpec || data.busbarNeeded || "\u2014"]),
            ]),
          ];
    return el("div", { class: "card" }, [
      el("div", { class: "busbar-block" }, [
        el("div", { class: "busbar-block-title" }, ["Neutral busbar"]),
        el("div", { class: "busbar-lines" }, lines),
        el("div", { class: "busbar-total" }, [
          el("span", {}, ["Neutral busbar cost"]),
          el("span", { class: "mono" }, [
            data.cost !== null
              ? "\u20B1" + formatMoney(data.cost)
              : data.source === "inStock"
                ? "no rate for this branch count"
                : "no rate for this AT",
          ]),
        ]),
        data.exceedsTable
          ? el("div", { class: "warn" }, [
              data.source === "inStock"
                ? "Branch count exceeds the grounding busbars table \u2014 needs a manual quote."
                : "Main breaker's AT exceeds the busbar table \u2014 needs a manual quote.",
            ])
          : null,
        data.widthMethod === "lugWidth" && (data.lugWidthTotal.missing > 0 || data.lugWidthTotal.flagged > 0)
          ? el("div", { class: "warn" }, [
              data.lugWidthTotal.missing > 0
                ? data.lugWidthTotal.missing + " breaker(s) have no resolvable connection lug \u2014 excluded from the width total, needs manual review. "
                : "",
              data.lugWidthTotal.flagged > 0
                ? data.lugWidthTotal.flagged + " breaker(s) already use the smallest available lug size (no size smaller exists) \u2014 excluded from the width total, needs manual review."
                : "",
            ])
          : null,
      ]),
    ]);
  }

  // Applies calibrated profit (markup on the subtotal), then applied
  // discount (off the profit-inclusive price) — either can be a flat peso
  // amount or a percent.
  function computeReceipt(subtotal) {
    const profitAmount = profitMode === "percent" ? subtotal * (profitValue / 100) : profitValue;
    const afterProfit = subtotal + profitAmount;
    const discountAmount = discountMode === "percent" ? afterProfit * (discountValue / 100) : discountValue;
    const grandTotal = afterProfit - discountAmount;
    return { subtotal, profitAmount, afterProfit, discountAmount, grandTotal };
  }

  function renderAtsMtsBlock(data) {
    if (data.noMain) {
      return el("div", { class: "card" }, [
        el("div", { class: "busbar-block" }, [
          el("div", { class: "busbar-block-title" }, [panelType === "MTS/ MTS MDP" ? "MTS price" : "ATS price"]),
          el("div", { class: "busbar-empty" }, ["Select a main breaker to calculate."]),
        ]),
      ]);
    }
    const rows = data.breakdown.map((b) =>
      el("div", { class: "busbar-line" }, [
        el("span", {}, [b.label]),
        el("span", { class: "mono" }, [formatMoney(b.cost)]),
      ])
    );
    return el("div", { class: "card" }, [
      el("div", { class: "busbar-block" }, [
        el("div", { class: "busbar-block-title" }, [panelType === "MTS/ MTS MDP" ? "MTS price" : "ATS price"]),
        el(
          "div",
          { class: "busbar-lines" },
          rows.length ? rows : [el("div", { class: "busbar-empty" }, ["No breakdown available."])]
        ),
        el("div", { class: "busbar-total" }, [
          el("span", {}, ["Total"]),
          el("span", { class: "mono" }, ["\u20B1" + formatMoney(data.cost)]),
        ]),
      ]),
    ]);
  }

  function renderBoxDimensionsBlock(data) {
    if (!data) {
      return el("div", { class: "card" }, [
        el("div", { class: "busbar-block" }, [
          el("div", { class: "busbar-block-title" }, ["Box dimensions"]),
          el("div", { class: "busbar-empty" }, ["Select a main breaker to calculate."]),
        ]),
      ]);
    }

    const sizeText =
      data.height !== null && data.width !== null
        ? Math.round(data.height) + "mm \u00d7 " + Math.round(data.width) + "mm \u00d7 " + data.depth + "mm"
        : "error - please check selection or manual quote data";
    const heightLines = data.isAtsMtsWithBranches
      ? [
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Main clearance (AT " + main.at + ")"]),
            el("span", { class: "mono" }, [data.mainClearance !== null ? data.mainClearance + "mm" : "\u2014"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Main lug factor (" + (data.clearanceRow ? data.clearanceRow.mgl_cat_no : "\u2014") + ")"]),
            el("span", { class: "mono" }, [
              data.mainLugFactor !== null
                ? (data.mainLugFactor === 0 ? "0mm (MCB, no lugs)" : data.mainLugFactor.toFixed(1) + "mm")
                : "\u2014",
            ]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Main breaker length"]),
            el("span", { class: "mono" }, [data.mainHeight + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, [
              "Branch clearance" +
                (data.branchClearanceAt !== null ? " (AT " + data.branchClearanceAt + ")" : ""),
            ]),
            el("span", { class: "mono" }, [data.branchClearance !== null ? data.branchClearance + "mm" : "\u2014"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, [
              "Branch block (" +
                data.branchBreakdown.map((b) => b.width + "mm \u00d7 " + b.rows).join(" + ") +
                ", qty " +
                data.branchQty +
                ")",
            ]),
            el("span", { class: "mono" }, [Math.round(data.branchBlockHeight) + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Insulator/ground stand"]),
            el("span", { class: "mono" }, [data.groundStand + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Backplate clearance"]),
            el("span", { class: "mono" }, [data.backplateClearance + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Height subtotal"]),
            el("span", { class: "mono" }, [data.height !== null ? Math.round(data.height) + "mm" : "\u2014"]),
          ]),
        ]
      : data.isAts || data.isMts
      ? [
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Breaker category"]),
            el("span", { class: "mono" }, [
              !data.panelBoxSize ? "\u2014" : data.panelBoxSize.frame === null ? "MCB only" : "MCCB",
            ]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["AT bracket"]),
            el("span", { class: "mono" }, [
              !data.panelBoxSize || data.panelBoxSize.frame === null
                ? "\u2014"
                : "\u2264 " + data.panelBoxSize.frame + "AF",
            ]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Length from " + (data.isAts ? "ATS" : "MTS") + " table"]),
            el("span", { class: "mono" }, [data.height !== null ? Math.round(data.height) + "mm" : "\u2014"]),
          ]),
        ]
      : data.isEcb
        ? [
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Top lug factor"]),
            el("span", { class: "mono" }, [data.mainLugFactor !== null ? data.mainLugFactor.toFixed(1) + "mm" : "\u2014"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Top clearance (AT " + main.at + ")"]),
            el("span", { class: "mono" }, [data.mainClearance !== null ? data.mainClearance + "mm" : "\u2014"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Main breaker height"]),
            el("span", { class: "mono" }, [data.mainHeight + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Bottom lug factor"]),
            el("span", { class: "mono" }, [data.mainLugFactor !== null ? data.mainLugFactor.toFixed(1) + "mm" : "\u2014"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Bottom clearance (AT " + main.at + ")"]),
            el("span", { class: "mono" }, [data.mainClearance !== null ? data.mainClearance + "mm" : "\u2014"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Height subtotal"]),
            el("span", { class: "mono" }, [data.height !== null ? Math.round(data.height) + "mm" : "\u2014"]),
          ]),
          ]
      : [
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Main clearance (AT " + main.at + ")"]),
            el("span", { class: "mono" }, [data.mainClearance !== null ? data.mainClearance + "mm" : "\u2014"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Main lug factor (" + (data.clearanceRow ? data.clearanceRow.mgl_cat_no : "\u2014") + ")"]),
            el("span", { class: "mono" }, [
              data.mainLugFactor !== null
                ? (data.mainLugFactor === 0 ? "0mm (MCB, no lugs)" : data.mainLugFactor.toFixed(1) + "mm")
                : "\u2014",
            ]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Main breaker height"]),
            el("span", { class: "mono" }, [data.mainHeight + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Main/branch gap"]),
            el("span", { class: "mono" }, [data.gap + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, [
              "Branch block (" +
                data.branchBreakdown.map((b) => b.width + "mm \u00d7 " + b.rows).join(" + ") +
                ", qty " +
                data.branchQty +
                ")",
            ]),
            el("span", { class: "mono" }, [Math.round(data.branchBlockHeight) + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Insulator/ground stand"]),
            el("span", { class: "mono" }, [data.groundStand + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Backplate clearance"]),
            el("span", { class: "mono" }, [data.backplateClearance + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Height subtotal"]),
            el("span", { class: "mono" }, [data.height !== null ? Math.round(data.height) + "mm" : "\u2014"]),
          ]),
        ];

    return el("div", { class: "card" }, [
      el("div", { class: "busbar-block" }, [
        el("div", { class: "busbar-block-title" }, ["Box dimensions"]),

        el("div", { class: "busbar-subtitle" }, ["Height"]),
        el("div", { class: "busbar-lines" }, heightLines),

        el("div", { class: "busbar-subtitle", style: "margin-top:14px;" }, ["Width"]),
        data.isAts || data.isMts
          ? el("div", { class: "busbar-lines" }, data.isAtsMtsWithBranches
            ? [
                el("div", { class: "busbar-line" }, [
                  el("span", {}, ["Default width from " + (data.isAts ? "ATS" : "MTS") + " table (" + main.poles + "P)"]),
                  el("span", { class: "mono" }, [
                    data.panelTableWidth !== null ? Math.round(data.panelTableWidth) + "mm" : "\u2014",
                  ]),
                ]),
                el("div", { class: "busbar-line" }, [
                  el("span", {}, ["MDP formula width"]),
                  el("span", { class: "mono" }, [
                    data.mdpWidth !== null ? Math.round(data.mdpWidth) + "mm" : "\u2014",
                  ]),
                ]),
                el("div", { class: "busbar-line" }, [
                  el("span", {}, ["Width used (higher value)"]),
                  el("span", { class: "mono" }, [data.width !== null ? Math.round(data.width) + "mm" : "\u2014"]),
                ]),
              ]
            : [
                el("div", { class: "busbar-line" }, [
                  el("span", {}, ["Width from " + (data.isAts ? "ATS" : "MTS") + " table (" + main.poles + "P)"]),
                  el("span", { class: "mono" }, [data.width !== null ? Math.round(data.width) + "mm" : "\u2014"]),
                ]),
              ])
          : data.assemblyMode
            ? el("div", { class: "busbar-lines" }, [
              el("div", { class: "busbar-line" }, [
                el("span", {}, ["Assembly width (fixed)"]),
                el("span", { class: "mono" }, ["400mm"]),
              ]),
              el("div", { class: "busbar-line" }, [
                el("span", {}, ["Width subtotal"]),
                el("span", { class: "mono" }, [Math.round(data.width) + "mm"]),
              ]),
              ])
          : el("div", { class: "busbar-lines" }, [
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Main width"]),
            el("span", { class: "mono" }, [data.mainWidth + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Branch height side A (AT " + (data.firstBranch ? data.firstBranch.rowData.at : "\u2014") + ")"]),
            el("span", { class: "mono" }, [data.heightSideA + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, [
              "Branch height side B (" +
                (data.heightSideBEntry ? "AT " + data.heightSideBEntry.rowData.at : "no qty>1 branch") +
                ")",
            ]),
            el("span", { class: "mono" }, [data.heightSideB + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, [
              "First branch (AT " + (data.side1.at !== null ? data.side1.at : "\u2014") + ") lug + clearance + interval",
            ]),
            el("span", { class: "mono" }, [
              data.side1.lugFactor !== null
                ? data.side1.lugFactor.toFixed(1) + " + " + data.side1.sideClearance + " + " + data.mainBranchInterval + "mm"
                : "\u2014",
            ]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, [
              "Second branch (AT " + (data.side2.at !== null ? data.side2.at : "\u2014") + ") lug + clearance + interval",
            ]),
            el("span", { class: "mono" }, [
              data.side2.lugFactor !== null
                ? data.side2.lugFactor.toFixed(1) + " + " + data.side2.sideClearance + " + " + data.mainBranchInterval + "mm"
                : "\u2014",
            ]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Width subtotal"]),
            el("span", { class: "mono" }, [data.width !== null ? Math.round(data.width) + "mm" : "\u2014"]),
          ]),
        ]),

        el("div", { class: "busbar-subtitle", style: "margin-top:14px;" }, ["Depth"]),
        el("div", { class: "busbar-lines" }, [
          el("div", { class: "busbar-line" }, [
            el("span", {}, [
              data.isAts || data.isMts
                ? "Depth from " + (data.isAts ? "ATS" : "MTS") + " table"
                : "Depth (based on main AT " + main.at + ")",
            ]),
            el("span", { class: "mono" }, [data.depth + "mm"]),
          ]),
        ]),

        el("div", { class: "busbar-total" }, [
          el("span", {}, ["Box size (L \u00d7 W \u00d7 D)"]),
          el("span", { class: "mono" }, [sizeText]),
        ]),
      ]),
    ]);
  }

  const STEEL_PANEL_COLORS = {
    "Enclosure base": "#C1501C",
    "Top / Bottom": "#2F6B4F",
    "Door / Cover": "#D9A441",
    "Back plate": "#4A6FA5",
  };
  const STEEL_PANEL_COLOR_FALLBACK = "#8A8577";

  // A split panel's label gets a "(N-way split)" suffix (e.g. "Door /
  // Cover (2-way split)"), so match on that prefix when an exact lookup
  // misses rather than falling back to gray for every split piece.
  function steelPanelColor(label) {
    if (STEEL_PANEL_COLORS[label]) return STEEL_PANEL_COLORS[label];
    const baseLabel = Object.keys(STEEL_PANEL_COLORS).find((base) => label.indexOf(base) === 0);
    return baseLabel ? STEEL_PANEL_COLORS[baseLabel] : STEEL_PANEL_COLOR_FALLBACK;
  }

  // Draws the actual nested layout from packSheets()'s placements: one
  // SVG per opened sheet, each piece drawn to scale and colored by panel
  // type, with a label when there's enough room to read it. This mirrors
  // exactly what the shelf-packing algorithm decided — not a separate
  // illustration — so it stays accurate if the box dimensions change.
  function renderSteelSheetDiagram(data) {
    const excludedLabels = data.rows.filter((r) => r.exceedsSheet).map((r) => r.label);
    const excludedNote = excludedLabels.length
      ? el("div", { class: "warn" }, [
          excludedLabels.join(", ") +
            (excludedLabels.length > 1 ? " are" : " is") +
            " individually too big for a single " + data.sheetW + "\u00d7" + data.sheetH +
            " sheet, so " + (excludedLabels.length > 1 ? "they're" : "it's") +
            " left out of the diagram below rather than shown incorrectly \u2014 see the rows above.",
        ])
      : null;

    if (!data.placements || data.placements.length === 0) {
      return excludedNote ? el("div", { class: "steel-sheet-diagram-wrap" }, [excludedNote]) : null;
    }

    const sheetPanels = [];
    for (let si = 0; si < data.totalSheets; si++) {
      const pieces = data.placements.filter((p) => p.sheet === si);
      const rectsMarkup = pieces
        .map((p) => {
          const color = steelPanelColor(p.label);
          const showLabel = p.w > 220 && p.h > 90;
          let markup =
            '<rect x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h +
            '" fill="' + color + '" fill-opacity="0.78" stroke="#1B1F22" stroke-width="4" />';
          if (showLabel) {
            const fontSize = Math.max(20, Math.min(34, p.h * 0.18));
            markup +=
              '<text x="' + (p.x + p.w / 2) + '" y="' + (p.y + p.h / 2) +
              '" text-anchor="middle" dominant-baseline="middle" font-size="' + fontSize +
              '" font-family="IBM Plex Sans, sans-serif" font-weight="600" fill="#1B1F22">' + p.label + "</text>";
          }
          return markup;
        })
        .join("");

      const svgMarkup =
        '<svg viewBox="0 0 ' + data.sheetW + " " + data.sheetH +
        '" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">' +
        '<rect x="0" y="0" width="' + data.sheetW + '" height="' + data.sheetH +
        '" fill="#FFFFFF" stroke="#1B1F22" stroke-width="6" />' +
        rectsMarkup +
        "</svg>";
      const svgWrap = el(
        "div",
        { class: "steel-sheet-diagram-svg-wrap", style: "aspect-ratio:" + data.sheetW + "/" + data.sheetH + ";", html: svgMarkup },
        []
      );

      sheetPanels.push(
        el("div", { class: "steel-sheet-diagram" }, [
          el("div", { class: "steel-sheet-diagram-title" }, ["Sheet " + (si + 1) + " of " + data.totalSheets]),
          svgWrap,
        ])
      );
    }

    const presentLabels = [...new Set(data.rows.filter((r) => !r.exceedsSheet).map((r) => r.label))];
    const legend = el(
      "div",
      { class: "steel-sheet-legend" },
      presentLabels.map((label) =>
        el("div", { class: "steel-sheet-legend-item" }, [
          el("span", {
            class: "steel-sheet-legend-swatch",
            style: "background:" + steelPanelColor(label) + ";",
          }),
          el("span", {}, [label]),
        ])
      )
    );

    return el("div", { class: "steel-sheet-diagram-wrap" }, [excludedNote, legend, ...sheetPanels]);
  }

  function renderSteelSheetBlock(data) {
    if (!data) {
      return el("div", { class: "card" }, [
        el("div", { class: "busbar-block" }, [
          el("div", { class: "busbar-block-title" }, ["Steel sheet allocation (DXF)"]),
          el("div", { class: "busbar-empty" }, ["Select a main breaker to calculate."]),
        ]),
      ]);
    }

    const rowLines = data.rows.map((r) =>
      el("div", { class: "busbar-line" }, [
        el("span", {}, [r.label + " (" + r.flatW + "mm \u00d7 " + r.flatH + "mm, qty " + r.qty + ")"]),
        el("span", { class: "mono" }, [r.exceedsSheet ? "doesn't fit on sheet" : r.areaPct.toFixed(1) + "% of sheet"]),
      ])
    );

    return el("div", { class: "card" }, [
      el("div", { class: "busbar-block" }, [
        el("div", { class: "busbar-block-title" }, ["Steel sheet allocation (DXF)"]),
        el("div", { class: "busbar-lines" }, [
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Sheet size"]),
            el("span", { class: "mono" }, [data.sheetW + "mm \u00d7 " + data.sheetH + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Flange allowance (per edge)"]),
            el("span", { class: "mono" }, [data.flange + "mm"]),
          ]),
          el("div", { class: "busbar-line" }, [
            el("span", {}, ["Cutting allowance (between pieces)"]),
            el("span", { class: "mono" }, [data.kerf + "mm"]),
          ]),
          ...rowLines,
        ]),
        el("div", { class: "busbar-total" }, [
          el("span", {}, ["Total sheets (all panels nested together)"]),
          el("span", { class: "mono" }, [String(data.totalSheetsWithSafety)]),
        ]),
        data.totalSheetsWithSafety > 0
          ? el("div", { class: "busbar-note" }, [
              "Includes +1 sheet safety margin (" + data.totalSheets + " actually nested, shown below).",
            ])
          : null,
        data.exceedsAny
          ? el("div", { class: "warn" }, [
              "One or more panels exceed the " + data.sheetW + "\u00d7" + data.sheetH + " sheet \u2014 needs a manual cutting plan.",
            ])
          : null,
        data.totalSheets > 0 || data.exceedsAny
          ? el("div", { class: "assembly-toggle", style: "margin-top:10px;" }, [
              el("label", { class: "assembly-toggle-label" }, [
                el("input", {
                  type: "checkbox",
                  checked: showSteelSheetDiagram ? "checked" : undefined,
                  onchange: (e) => {
                    showSteelSheetDiagram = e.target.checked;
                    render();
                  },
                }),
                el("span", {}, ["Show visual guide"]),
              ]),
            ])
          : null,
        showSteelSheetDiagram ? renderSteelSheetDiagram(data) : null,
      ]),
    ]);
  }

  // Box price from steel sheet material: sum of all nested pieces' own
  // areas (padded for cutting/scrap loss), as a fraction of one sheet,
  // priced against a user-entered per-sheet rate. A separate, optional
  // calculation from the manual "Box price" field above it — this is a
  // suggestion the user can copy in, not an automatic override.
  // Box price, receipt-style like the Estimate card: label on the left,
  // amount on the right, rate controls inline, and the summed box price
  // at the bottom. Each rate row has the same unit/₱ toggle pattern as
  // the Estimate's markup/discount rows.
  function renderCostingBlock(totals) {
    const data = totals.steelSheets;
    const money = (v) => (v === null || v === undefined ? "\u2014" : "\u20B1" + formatMoney(v));

    function selectEl(options, current, onPick) {
      return el(
        "select",
        { class: "receipt-adjust-select", onchange: (e) => { onPick(e.target.value); render(); } },
        options.map(([value, label]) =>
          el("option", { value, selected: current === value ? "selected" : undefined }, [label])
        )
      );
    }

    function numInput(value, onValue, step) {
      return el("input", {
        type: "number",
        class: "receipt-adjust-input",
        min: "0",
        step: step || "any",
        value: String(value),
        // change (not input) so the field isn't replaced mid-typing
        onchange: (e) => { onValue(parseFloat(e.target.value) || 0); render(); },
      });
    }

    function safetyFactorInput() {
      return el("input", {
        type: "number",
        class: "receipt-adjust-input",
        min: "1",
        step: "0.01",
        required: "required",
        value: String(boxSafetyFactor),
        onchange: (e) => {
          e.target.setCustomValidity("");
          const value = Number(e.target.value);
          if (!e.target.validity.valid || !Number.isFinite(value) || value < 1) {
            e.target.setCustomValidity("Enter a safety factor of 1 or greater.");
            e.target.reportValidity();
            return;
          }
          boxSafetyFactor = value;
          saveBoxSafetyFactor();
          render();
        },
      });
    }

    function row(label, controls, amount) {
      return el("div", { class: "receipt-adjust-row" }, [
        el("span", { class: "receipt-adjust-label" }, [label]),
        ...controls,
        el("span", { class: "receipt-adjust-amount" }, [amount]),
      ]);
    }

    // Material loss range presets (15-25%); keep a custom saved value
    // selectable too so loading an older quote doesn't lose it.
    const lossOptions = [15, 20, 25];
    if (lossOptions.indexOf(materialLossPct) === -1) lossOptions.push(materialLossPct);
    lossOptions.sort((a, b) => a - b);

    const rows = [
      row(
        "Steel sheet",
        [numInput(steelSheetPrice, (v) => { steelSheetPrice = v; })],
        data && steelSheetPrice > 0 ? money(totals.materialCost) : "\u2014"
      ),
      row(
        "Material loss",
        [selectEl(lossOptions.map((p) => [String(p), p + "%"]), String(materialLossPct), (v) => { materialLossPct = parseFloat(v); })],
        data ? (data.areaFractionOfSheet * 100).toFixed(1) + "% sheet" : "\u2014"
      ),
      row(
        "Laser cut",
        [
          selectEl([["rate", "\u20B1/mm"], ["flat", "\u20B1"]], laserMode, (v) => { laserMode = v; }),
          laserMode === "flat"
            ? numInput(laserFlat, (v) => { laserFlat = v; })
            : numInput(laserRate, (v) => { laserRate = v; }, "0.001"),
        ],
        money(totals.laserCutCost)
      ),
      row(
        "Powder coat",
        [
          selectEl([["rate", "\u20B1/m\u00b2"], ["flat", "\u20B1"]], powderMode, (v) => { powderMode = v; }),
          powderMode === "flat"
            ? numInput(powderFlat, (v) => { powderFlat = v; })
            : numInput(powderCoatRate, (v) => { powderCoatRate = v; }),
        ],
        money(totals.powderCoatingCost)
      ),
      row(
        "Labor",
        [
          selectEl([["perUnit", "per unit"], ["perHour", "per hour"]], laborMode, (v) => { laborMode = v; }),
          laborMode === "perHour"
            ? numInput(laborRatePerHour, (v) => { laborRatePerHour = v; })
            : numInput(laborRatePerUnit, (v) => { laborRatePerUnit = v; }),
        ],
        money(totals.laborCost)
      ),
      laborMode === "perHour"
        ? row("Labor hours", [numInput(laborHours, (v) => { laborHours = v; })], "")
        : null,
      row("Other", [numInput(boxPrice, (v) => { boxPrice = v; })], money(boxPrice || null)),
      row("Safety factor (×)", [safetyFactorInput()], "Applied to box subtotal"),
    ];

    return el("div", { class: "card receipt costing-compact", style: "margin-top:14px;" }, [
      el("div", { class: "receipt-title" }, ["Box price"]),
      ...rows,
      el("div", { class: "receipt-line subtotal" }, [
        el("span", {}, ["Box price"]),
        el("span", { class: "mono" }, [data ? "\u20B1" + formatMoney(totals.boxPrice) : "\u2014"]),
      ]),
    ]);
  }

  function trashIcon() {
    const span = el("span", { html: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"></path></svg>' }, []);
    return span;
  }

  function computeTotals() {
    let cost = 0;
    let circuitCount = 0;
    let missing = 0;
    const breakerLines = [];

    function consider(sel, label) {
      const rowData = resolveRowData(sel);
      if (!rowData) return;
      circuitCount += sel.qty;
      if (sel.spare || sel.space) {
        breakerLines.push({
          label, brand: rowData.brand, model: rowData.model, at: rowData.at, poles: rowData.poles,
          qty: sel.qty, unitPrice: null, lineCost: 0, spare: !!sel.spare, space: !!sel.space,
        });
        return; // spares/spaces occupy busbar space but carry no breaker cost
      }
      const price = parsePrice(rowData.price);
      if (price === null) {
        missing += 1;
        breakerLines.push({
          label, brand: rowData.brand, model: rowData.model, at: rowData.at, poles: rowData.poles,
          qty: sel.qty, unitPrice: null, lineCost: null, spare: false,
        });
      } else {
        cost += price * sel.qty;
        breakerLines.push({
          label, brand: rowData.brand, model: rowData.model, at: rowData.at, poles: rowData.poles,
          qty: sel.qty, unitPrice: price, lineCost: price * sel.qty, spare: false,
        });
      }
    }

    consider(main, "Main");
    activeBranches().forEach((sel, i) => consider(sel, "Branch " + (i + 1)));

    const breakersCost = cost; // breakers only, before busbars/lugs/box/etc.

    const eligible = assemblyEligible();
    // Eligibility can be lost mid-session (e.g. a non-MCB branch gets
    // added while assembly mode was on) — when that happens, actually
    // turn the setting off rather than leaving it true-but-unused: the
    // checkbox shows unchecked (not just disabled), and every downstream
    // calculation that reads useAssembly directly (box gap/ground-stand/
    // width overrides below) correctly reverts to standard busbar sizing
    // instead of silently keeping assembly-mode numbers alive.
    if (!eligible && useAssembly) useAssembly = false;
    const assembly = eligible && useAssembly ? computeAssembly() : null;

    const mainBusbar = computeMainBusbar();
    const branchBusbar = computeBranchBusbar();

    let busbarTotal = 0;
    if (assembly) {
      // assembly replaces both main and branch busbar cost
      busbarTotal = assembly.cost !== null ? assembly.cost : 0;
    } else {
      if (branchBusbar) busbarTotal += branchBusbar.cost;
      if (mainBusbar && mainBusbar.cost !== null) busbarTotal += mainBusbar.cost;
    }
    busbarTotal *= BUSBAR_SAFETY_FACTOR;
    cost += busbarTotal;

    const mainMechLugs = computeMainMechLugs(mainLugMultiplier);
    const branchMechLugs = computeBranchMechLugs();
    const mechLugs = {
      cost: mainMechLugs.cost + branchMechLugs.cost,
      missing: mainMechLugs.missing + branchMechLugs.missing,
      main: mainMechLugs,
      branches: branchMechLugs,
    };
    cost += mechLugs.cost;

    const groundLugs = computeGroundLugs();
    cost += groundLugs.cost;

    // Cable trays carry no ground or neutral busbars.
    const groundBusbar = panelType === "Cable Tray" ? null : computeGroundBusbar();
    // Custom (cut-to-size) ground/neutral busbars carry the same x1.2 busbar
    // safety factor as main/branch busbars; in-stock ones do not.
    const groundBusbarCharged =
      groundBusbar && groundBusbar.cost !== null
        ? groundBusbar.cost * (groundBusbar.source === "custom" ? BUSBAR_SAFETY_FACTOR : 1)
        : 0;
    cost += groundBusbarCharged;

    const neutralBusbar = computeNeutralBusbar(needsNeutralBar && panelType !== "Cable Tray");
    const neutralBusbarCharged =
      neutralBusbar.cost !== null
        ? neutralBusbar.cost * (neutralBusbar.source === "custom" ? BUSBAR_SAFETY_FACTOR : 1)
        : 0;
    cost += neutralBusbarCharged;

    const busbarGutterCost = computeBusbarGutterCost();
    if (busbarGutterCost && busbarGutterCost.cost !== null) cost += busbarGutterCost.cost;

    const boxDimensions = isTrayOrGutter()
      ? { width: trayWidth, height: trayLength, depth: trayHeight, exceedsTable: false }
      : computeBoxDimensions();
    const steelSheets = computeSteelSheetAllocation(boxDimensions);

    const laserCutCost = computeLaserCutCost(boxDimensions);
    const powderCoatingCost = computePowderCoatingCost(steelSheets);
    const laborCost = computeLaborCost(boxDimensions);
    const materialCost = steelSheets && steelSheetPrice > 0 ? steelSheets.computedBoxPrice : null;

    // Box price = steel sheet material + laser + powder coating + labor
    // + any manual "other" amount, summed once (not added line by line
    // elsewhere, so nothing double counts).
    const boxPriceSubtotal =
      (materialCost || 0) + (laserCutCost || 0) + (powderCoatingCost || 0) + (laborCost || 0) + boxPrice;
    const boxPriceTotal = boxPriceSubtotal * boxSafetyFactor;
    cost += boxPriceTotal;

    const atsMts = computeAtsMtsCost();
    if (atsMts && atsMts.cost) cost += atsMts.cost;

    return {
      cost, breakersCost, groundBusbarCharged, neutralBusbarCharged, circuitCount, missing, mainBusbar, branchBusbar, busbarTotal, breakerLines,
      assemblyEligible: eligible, assembly, mechLugs, groundLugs, groundBusbar, neutralBusbar, busbarGutterCost, boxDimensions, steelSheets, atsMts,
      laserCutCost, powderCoatingCost, laborCost, materialCost,
      boxPrice: boxPriceTotal,
      boxSafetyFactor,
      boxOtherPrice: boxPrice,
    };
  }

  // Plain-language list of everything that is missing from (or not priced in)
  // the current estimate. Empty list = the estimate is complete. Used by the
  // "Save to PO" prompt and stored on the PO line so it can be flagged there.
  function collectWarnings(totals) {
    const w = [];

    if (isTrayOrGutter()) {
      if (!trayLength || !trayWidth || !trayHeight) w.push("Box: length, width and depth must all be entered");
      if ((panelType === "Gutter" || panelType === "Pull Box") && busbarGutter) {
        if (!busbarGutterKey) w.push("Busbar gutter: no busbar size selected");
        else if (totals.busbarGutterCost && totals.busbarGutterCost.cost === null) w.push("Busbar gutter: no rate for the selected busbar");
      }
      if (totals.steelSheets && totals.steelSheets.exceedsAny) w.push("Box: a panel exceeds the sheet size and is left out of the material price");
      return w;
    }

    const mainData = resolveRowData(main);
    if (!mainData) return ["No main breaker selected"];

    if (totals.missing > 0) {
      w.push(totals.missing + " breaker model" + (totals.missing !== 1 ? "s have" : " has") + " no price (NO PRICE)");
    }

    if (totals.assembly) {
      if (totals.assembly.overCapacity) w.push("Assembly: none large enough for " + totals.assembly.totalWays + " ways");
    } else {
      if (totals.mainBusbar && totals.mainBusbar.exceedsTable) w.push("Main busbar: no rate for " + mainData.at + "A");
      if (totals.mainBusbar && totals.mainBusbar.lugRunMissing) w.push("Lug run: no lug size found for the main breaker's " + mainData.at + "A, so the lug run is left out");
      if (totals.branchBusbar && totals.branchBusbar.exceedsCount > 0) {
        w.push("Branch busbar: no rate for " + totals.branchBusbar.exceedsCount + " cut" + (totals.branchBusbar.exceedsCount !== 1 ? "s" : ""));
      }
    }

    if (totals.mechLugs.main.missing > 0) w.push("Mech lugs: no bracket for the main breaker's " + mainData.at + "A");
    if (totals.mechLugs.branches.missing > 0) {
      w.push("Mech lugs: no bracket for " + totals.mechLugs.branches.missing + " branch circuit" + (totals.mechLugs.branches.missing !== 1 ? "s" : ""));
    }
    if (totals.groundLugs.missing > 0) {
      w.push("Ground lugs: no bracket for " + totals.groundLugs.missing + " circuit" + (totals.groundLugs.missing !== 1 ? "s" : ""));
    }
    if (totals.groundBusbar && totals.groundBusbar.cost === null) {
      w.push("Ground busbar: " + (totals.groundBusbar.source === "inStock" ? "branch count exceeds the grounding table" : "no rate for " + mainData.at + "A"));
    }
    if (totals.neutralBusbar && totals.neutralBusbar.enabled && totals.neutralBusbar.cost === null) {
      w.push("Neutral busbar: " + (totals.neutralBusbar.source === "inStock" ? "branch count exceeds the grounding table" : "no rate for " + mainData.at + "A"));
    }
    if (totals.atsMts && !totals.atsMts.noMain && totals.atsMts.exceedsTable) {
      w.push("ATS/MTS: main AT/poles not found in the ATS/MTS table");
    }

    const bd = totals.boxDimensions;
    if (bd && bd.exceedsTable) {
      w.push(bd.isEcb || bd.isAts || bd.isMts
        ? "Box: no box size in the table for the main breaker"
        : "Box: clearance not found for the main breaker");
    } else if (!bd || bd.width === null || bd.height === null) {
      w.push("Box: size could not be calculated (a main-only panel should use ECB)");
    } else if (totals.steelSheets && totals.steelSheets.exceedsAny) {
      w.push("Box: a panel exceeds the sheet size and is left out of the material price");
    }
    return w;
  }

  // ===========================================================================
  // Builder conveniences: toast, new panel, draft autosave, quick add
  // ===========================================================================
  let poSaveOk = false; // true right after a successful save, to offer next steps
  const ESTIMATE_KEY = "builder_estimate_open";
  const SIDEBAR_DOCK_WIDTH = 1100; // wide screens dock the Estimate beside the form; narrower ones slide it over
  let estimateOpen = (() => {
    try {
      const v = window.localStorage.getItem(ESTIMATE_KEY);
      if (v === "1") return true;
      if (v === "0") return false;
    } catch (e) { /* ignore */ }
    return window.innerWidth >= SIDEBAR_DOCK_WIDTH;
  })();

  // Opens or closes the Estimate side panel without re-drawing the form.
  function setEstimateOpen(open) {
    estimateOpen = open;
    try { window.localStorage.setItem(ESTIMATE_KEY, open ? "1" : "0"); } catch (e) { /* ignore */ }
    const layout = document.querySelector(".bld-layout");
    if (!layout) { render(); return; }
    layout.classList.toggle("sidebar-open", open);
    const toggle = document.getElementById("bld-estimate-toggle");
    if (toggle) {
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      const chev = toggle.querySelector(".bld-chevron");
      if (chev) chev.textContent = open ? "\u25C2" : "\u25B8";
    }
  }
  let quickAddText = "";
  let quickAddBrand = "";
  let quickAddModel = "";
  let quickAddOpen = false;
  let draftTimer = null;
  let draftSavedSignature = "";
  const DRAFT_KEY = "builder_draft_v1";

  let bldToastTimer = null;
  function bldToast(message, action) {
    let box = document.getElementById("bld-toast");
    if (!box) {
      box = el("div", { id: "bld-toast", class: "adm-toast", role: "status", "aria-live": "polite" });
      document.body.appendChild(box);
    }
    box.innerHTML = "";
    box.className = "adm-toast show";
    box.appendChild(el("span", {}, [message]));
    if (action) {
      box.appendChild(el("button", { type: "button", class: "adm-toast-btn", onclick: () => { box.className = "adm-toast"; action.run(); } }, [action.label]));
    }
    clearTimeout(bldToastTimer);
    bldToastTimer = setTimeout(() => { box.className = "adm-toast"; }, action ? 9000 : 3500);
  }

  // Raw state of the panel being built (the same fields getBuilderConfig reports,
  // without the derived prices). Used for the autosaved draft and for undo.
  function stateSnapshot() {
    return {
      main: { ...main },
      branches: branches.map((b) => ({ ...b })),
      useAssembly, mainLugMultiplier, panelType, supplyVoltage, needsNeutralBar, busbarSourceMode,
      trayLength, trayWidth, trayHeight, busbarGutter, busbarGutterKey, busbarGutterLength, busbarGutterQty, insulatorSupportPrice,
      profitMode, profitValue, discountMode, discountValue,
      mountingType, nemaRating, giGauge, boxPrice, steelSheetPrice, materialLossPct,
      boxSafetyFactor,
      laserRate, laserMode, laserFlat, powderCoatRate, powderMode, powderFlat, laborMode, laborRatePerUnit, laborHours, laborRatePerHour,
    };
  }

  function hasPanelContent() {
    return !!(main.brand || branches.some((r) => r.brand) || trayLength || trayWidth || trayHeight);
  }

  function clearDraft() {
    clearTimeout(draftTimer);
    try { window.localStorage.removeItem(DRAFT_KEY); } catch (e) { /* ignore */ }
  }

  // Keeps what you are building safe across reloads and app updates.
  function scheduleDraftSave() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      try {
        if (!hasPanelContent()) { window.localStorage.removeItem(DRAFT_KEY); return; }
        const snap = stateSnapshot();
        const signature = JSON.stringify(snap);
        if (signature === draftSavedSignature) { window.localStorage.removeItem(DRAFT_KEY); return; } // already in the PO
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), name: poItemName, config: snap }));
      } catch (e) { /* storage unavailable or full: the draft is a convenience only */ }
    }, 300);
  }

  function markDraftSaved() {
    draftSavedSignature = JSON.stringify(stateSnapshot());
    clearDraft();
  }

  function readDraft() {
    try {
      const d = JSON.parse(window.localStorage.getItem(DRAFT_KEY));
      return d && d.config ? d : null;
    } catch (e) {
      return null;
    }
  }

  // "PANEL 3" -> "PANEL 4"; names without a trailing number are left alone.
  function nextItemName(name) {
    const m = String(name || "").match(/^(.*?)(\d+)\s*$/);
    return m ? m[1] + (Number(m[2]) + 1) : name;
  }

  function resetBuilder(opts) {
    opts = opts || {};
    const previous = stateSnapshot();
    const previousName = poItemName;
    if (window.getPOEditingId && window.getPOEditingId() !== null && window.cancelPOEdit) window.cancelPOEdit();
    main = emptyRow();
    branches = [emptyRow()];
    trayLength = 0; trayWidth = 0; trayHeight = 0;
    busbarGutter = false; busbarGutterKey = ""; busbarGutterLength = 0; busbarGutterQty = 1;
    useAssembly = false;
    mainLugMultiplier = 1;
    neutralBarManual = false;
    needsNeutralBar = neutralBarRecommended();
    if (panelType === "ATS/ATS MDP" || panelType === "MTS/ MTS MDP") main.qty = 2;
    if (panelType === "ECB") branches = [];
    applyBoxPricingDefaults(panelType);
    poItemName = opts.keepName ? poItemName : nextItemName(poItemName);
    poSaveMessage = "";
    poSaveOk = false;
    poConfirmingIncomplete = false;
    markDraftSaved();
    render();
    window.scrollTo(0, 0);
    if (!opts.quiet) {
      bldToast("Started a new panel.", {
        label: "Undo",
        run: () => { window.loadBuilderConfig(previous); poItemName = previousName; render(); },
      });
    }
  }

  // ---- Quick add: "20A 2P x12, 30A 2P x4, 60A 3P" ----
  function parseQuickAdd(text, brand, modelPref) {
    const items = [];
    const errors = [];
    String(text || "").split(/[,;\n]+/).map((t) => t.trim()).filter(Boolean).forEach((tok) => {
      const polesPart = "(?:(\\d)\\s*P)?";
      const flagPart = "(?:\\s+(spare|space))?";
      let m = tok.match(new RegExp("^(\\d+(?:\\.\\d+)?)\\s*A?\\s*" + polesPart + "\\s*(?:[x\u00D7*]\\s*(\\d+))?" + flagPart + "$", "i"));
      let at;
      let poles;
      let qty;
      let flag;
      if (m) { at = Number(m[1]); poles = m[2] ? Number(m[2]) : null; qty = m[3] ? Number(m[3]) : 1; flag = m[4]; }
      else {
        m = tok.match(new RegExp("^(\\d+)\\s*[x\u00D7*]\\s*(\\d+(?:\\.\\d+)?)\\s*A?\\s*" + polesPart + flagPart + "$", "i"));
        if (m) { qty = Number(m[1]); at = Number(m[2]); poles = m[3] ? Number(m[3]) : null; flag = m[4]; }
      }
      if (!m) { errors.push("\u201C" + tok + "\u201D: write it like 20A 2P x12"); return; }
      if (!(qty >= 1)) { errors.push("\u201C" + tok + "\u201D: quantity must be 1 or more"); return; }
      const sameAt = BREAKERS.filter((b) => b.brand === brand && Number(b.at) === at);
      if (!sameAt.length) { errors.push("\u201C" + tok + "\u201D: " + brand + " has no " + at + "A breaker"); return; }
      let polesChosen = poles;
      if (polesChosen === null) {
        const available = Array.from(new Set(sameAt.map((b) => Number(b.poles)))).sort();
        if (available.length > 1) { errors.push("\u201C" + tok + "\u201D: add the poles, e.g. " + at + "A " + available[0] + "P (available: " + available.map((p) => p + "P").join(", ") + ")"); return; }
        polesChosen = available[0];
      }
      const candidates = sameAt.filter((b) => Number(b.poles) === polesChosen);
      if (!candidates.length) { errors.push("\u201C" + tok + "\u201D: " + brand + " has no " + at + "A " + polesChosen + "P breaker"); return; }
      const models = Array.from(new Set(candidates.map((b) => b.model)));
      const model = modelPref && models.includes(modelPref) ? modelPref : models[0];
      const sel = {
        brand, at: String(at), poles: String(polesChosen), model, qty,
        spare: !!flag && flag.toLowerCase() === "spare",
        space: !!flag && flag.toLowerCase() === "space",
      };
      items.push({ sel, token: tok, others: models.length > 1 ? models.length - 1 : 0 });
    });
    return { items, errors };
  }

  function renderQuickAdd() {
    const brands = optionsFor("brand", emptyRow());
    const lastBrand = (branches.slice().reverse().find((r) => r.brand) || {}).brand;
    if (!brands.includes(quickAddBrand)) quickAddBrand = lastBrand && brands.includes(lastBrand) ? lastBrand : brands[0] || "";
    const models = Array.from(new Set(BREAKERS.filter((b) => b.brand === quickAddBrand).map((b) => b.model)));
    if (quickAddModel && !models.includes(quickAddModel)) quickAddModel = "";

    const preview = el("div", { class: "bld-quick-preview" });
    const addBtn = el("button", { type: "button", class: "add-btn", disabled: "disabled" }, [plusIcon(), "Add circuits"]);
    let current = { items: [], errors: [] };

    function refreshPreview() {
      current = parseQuickAdd(quickAddText, quickAddBrand, quickAddModel);
      preview.innerHTML = "";
      current.items.forEach((it) => {
        const row = resolveRowData(it.sel);
        const price = row ? parsePrice(row.price) : null;
        preview.appendChild(el("span", { class: "bld-chip" }, [
          it.sel.at + "A " + it.sel.poles + "P \u00B7 " + it.sel.model + " \u00D7 " + it.sel.qty +
            (it.sel.spare ? " (spare)" : it.sel.space ? " (space)" : price !== null ? " \u00B7 \u20B1" + formatMoney(price * it.sel.qty) : " \u00B7 quote"),
        ]));
      });
      current.errors.forEach((msg) => preview.appendChild(el("div", { class: "bld-quick-error" }, [msg])));
      addBtn.disabled = !(current.items.length && !current.errors.length);
      if (addBtn.disabled) addBtn.setAttribute("disabled", "disabled"); else addBtn.removeAttribute("disabled");
    }

    addBtn.addEventListener("click", () => {
      refreshPreview();
      if (!current.items.length || current.errors.length) return;
      const kept = branches.filter((r) => r.brand || r.at || r.poles || r.model); // drop empty placeholder rows
      branches = [...kept, ...current.items.map((it) => it.sel)];
      quickAddText = "";
      if (!neutralBarManual) needsNeutralBar = neutralBarRecommended();
      const n = current.items.length;
      render();
      bldToast("Added " + n + " circuit" + (n === 1 ? "" : "s") + ".");
    });

    const input = el("input", {
      type: "text",
      class: "bld-quick-input",
      placeholder: "20A 2P x12, 30A 2P x4, 60A 3P",
      "aria-label": "Circuits to add",
      value: quickAddText,
      oninput: (e) => { quickAddText = e.target.value; refreshPreview(); },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); addBtn.click(); } },
    });

    const box = el("details", { class: "bld-quick", ontoggle: (e) => { quickAddOpen = e.target.open; } }, [
      el("summary", {}, ["Quick add \u2014 type several circuits at once"]),
      el("div", { class: "bld-quick-body" }, [
        el("div", { class: "bld-quick-row" }, [
          el("label", { class: "bld-quick-field" }, ["Brand", el("select", { onchange: (e) => { quickAddBrand = e.target.value; quickAddModel = ""; render(); } },
            brands.map((b) => el("option", { value: b, selected: b === quickAddBrand ? "selected" : undefined }, [b])))]),
          el("label", { class: "bld-quick-field" }, ["Model", el("select", { onchange: (e) => { quickAddModel = e.target.value; refreshPreview(); } },
            [el("option", { value: "" }, ["Automatic (first match)"])].concat(models.map((m) => el("option", { value: m, selected: m === quickAddModel ? "selected" : undefined }, [m]))))]),
          el("label", { class: "bld-quick-field grow" }, ["Circuits", input]),
          addBtn,
        ]),
        el("div", { class: "bld-quick-help" }, ["Write each circuit as amps, poles and quantity: ", el("code", {}, ["20A 2P x12"]), ". Add ", el("code", {}, ["spare"]), " or ", el("code", {}, ["space"]), " at the end if needed. Separate circuits with commas."]),
        preview,
      ]),
    ]);
    if (quickAddOpen) box.setAttribute("open", "open");
    refreshPreview();
    return box;
  }

  function renderSummaryBar(totals, receipt, warnings, mainData, runSaveFlow, editingId) {
    const circuits = totals.circuitCount;
    const where = isTrayOrGutter()
      ? panelType + " \u00B7 " + (trayLength || 0) + " \u00D7 " + (trayWidth || 0) + " \u00D7 " + (trayHeight || 0) + " mm"
      : panelType + " \u00B7 " + (mainData ? [mainData.brand, mainData.model, mainData.at + "A", mainData.poles + "P"].join(" ") : "no main breaker yet");
    return el("div", { class: "bld-summary", id: "bld-summary" }, [
      el("label", { class: "bld-name" }, [
        el("span", { class: "bld-name-label" }, ["Panel name"]),
        el("input", {
          type: "text",
          class: "bld-name-input",
          placeholder: "e.g. PANEL BOARD 1",
          "aria-label": "Panel board name",
          value: poItemName,
          oninput: (e) => { poItemName = e.target.value; scheduleDraftSave(); },
        }),
      ]),
      el("div", { class: "bld-summary-main" }, [
        el("div", { class: "bld-summary-title" }, [where]),
        el("div", { class: "bld-summary-sub" }, [
          isTrayOrGutter() ? "Box only" : circuits + " breaker" + (circuits === 1 ? "" : "s") + " selected",
          warnings.length
            ? el("button", {
                type: "button",
                class: "bld-flag",
                title: warnings.join("\n"),
                onclick: () => {
                  setEstimateOpen(true);
                  const t = document.getElementById("bld-issues");
                  if (t && t.scrollIntoView) t.scrollIntoView({ block: "nearest" });
                },
              }, ["\u26A0 " + warnings.length + " issue" + (warnings.length === 1 ? "" : "s")])
            : null,
        ]),
      ]),
      el("button", {
        type: "button",
        class: "bld-summary-total",
        id: "bld-estimate-toggle",
        "aria-expanded": estimateOpen ? "true" : "false",
        "aria-controls": "bld-sidebar",
        title: "Show or hide the full estimate",
        onclick: () => setEstimateOpen(!estimateOpen),
      }, [
        el("span", { class: "bld-summary-label" }, ["Estimate ", el("span", { class: "bld-chevron" }, [estimateOpen ? "\u25C2" : "\u25B8"])]),
        el("span", { class: "bld-summary-amount mono" }, ["\u20B1" + formatMoney(receipt.grandTotal)]),
      ]),
      el("div", { class: "bld-summary-actions" }, [
        el("button", { type: "button", class: "add-btn", onclick: runSaveFlow }, [editingId !== null ? "Update PO line" : "+ Save to PO"]),
        el("button", { type: "button", class: "toolbar-btn", onclick: () => resetBuilder(), title: "Clear this panel and start another" }, ["New panel"]),
      ]),
    ]);
  }

  // The Estimate lives in a side panel: docked beside the form on wide screens,
  // sliding over it on narrow ones.
  function renderEstimateSidebar(receiptCard, warnings) {
    const issues = warnings.length
      ? el("div", { class: "bld-issues", id: "bld-issues", role: "alert" }, [
          el("div", { class: "bld-issues-title" }, ["\u26A0 " + warnings.length + " item" + (warnings.length === 1 ? " needs" : "s need") + " attention"]),
          el("ul", {}, warnings.map((t) => el("li", {}, [t]))),
        ])
      : null;
    return el("aside", { class: "bld-sidebar", id: "bld-sidebar", "aria-label": "Estimate" }, [
      el("div", { class: "bld-sidebar-head" }, [
        el("strong", {}, ["Estimate"]),
        el("span", { class: "grow" }),
        el("button", { type: "button", class: "adm-icon-btn", "aria-label": "Hide the estimate", onclick: () => setEstimateOpen(false) }, ["\u2715"]),
      ]),
      el("div", { class: "bld-sidebar-body", id: "bld-sidebar-body" }, [issues, receiptCard]),
    ]);
  }

  function renderSectionNav(wrap) {
    const targets = Array.from(wrap.querySelectorAll("[data-nav]"));
    if (targets.length < 2) return null;
    return el("div", { class: "bld-nav", role: "navigation", "aria-label": "Jump to a section" }, targets.map((t) =>
      el("button", {
        type: "button",
        class: "bld-nav-chip",
        onclick: () => { if (t.scrollIntoView) t.scrollIntoView({ behavior: "smooth", block: "start" }); },
      }, [t.getAttribute("data-nav")])
    ));
  }

  function render() {
    const oldSidebarBody = document.getElementById("bld-sidebar-body");
    const sidebarScroll = oldSidebarBody ? oldSidebarBody.scrollTop : 0;
    app.innerHTML = "";
    const wrap = el("div", { class: "wrap" }, []);

    function brandLogo(className) {
      return el("div", { class: className + " brand-logo", role: "img", "aria-label": "JN Controls Engineering Services" }, [
        el("span", { class: "brand-logo-mark" }, ["JN"]),
        el("span", { class: "brand-logo-name" }, [
          el("span", {}, ["CONTROLS"]),
          el("span", {}, ["ENGINEERING"]),
          el("span", {}, ["SERVICES"]),
        ]),
      ]);
    }

    // Header
    const header = el("div", { class: "header" }, [
      el("div", {}, [
        el("div", { class: "eyebrow" }, [zapIcon(), "Estimator"]),
        el("h1", {}, ["Panel board builder"]),
      ]),
      brandLogo("builder-logo"),
    ]);
    wrap.appendChild(header);

    // Panel info bar: panel type, supply voltage, wiring description
    const mainDataForDesc = resolveRowData(main);
    const descText = supplyDescription(supplyVoltage, mainDataForDesc ? mainDataForDesc.poles : null);
    const panelInfoBar = el("div", { class: "panel-info-bar" }, [
      el("select", {
        class: "panel-info-select",
        onchange: (e) => {
          const wasAtsMts = panelType === "ATS/ATS MDP" || panelType === "MTS/ MTS MDP";
          panelType = e.target.value;
          const isAtsMtsNow = panelType === "ATS/ATS MDP" || panelType === "MTS/ MTS MDP";
          if (isAtsMtsNow) main.qty = 2;
          else if (wasAtsMts) main.qty = 1;
          applyBoxPricingDefaults(panelType);
          if (panelType === "ECB") branches = [];
          if (isTrayOrGutter()) {
            branches = [];
            main = emptyRow();
          }
          render();
        },
      }, ["MDP", "ECB", "MTS/ MTS MDP", "ATS/ATS MDP", "Cable Tray", "Gutter", "Pull Box"].map((opt) =>
        el("option", { value: opt, selected: opt === panelType ? "selected" : undefined }, [opt])
      )),
      el("div", { class: "panel-info-right" }, [
        el("select", {
          class: "panel-info-select",
          onchange: (e) => {
            supplyVoltage = parseInt(e.target.value, 10);
            if (!neutralBarManual) needsNeutralBar = neutralBarRecommended();
            render();
          },
        }, [230, 400].map((v) =>
          el("option", { value: String(v), selected: v === supplyVoltage ? "selected" : undefined }, [v + "V"])
        )),
        el("span", { class: "panel-info-desc" }, [descText]),
      ]),
    ]);
    wrap.appendChild(panelInfoBar);

    // Enclosure info bar: mounting + NEMA rating + GI gauge (feeds the PO description)
    const enclosureBar = el("div", { class: "panel-info-bar" }, [
      el("select", {
        class: "panel-info-select",
        onchange: (e) => { mountingType = e.target.value; render(); },
      }, ["SURFACE MOUNTED", "FLUSH MOUNTED"].map((opt) =>
        el("option", { value: opt, selected: opt === mountingType ? "selected" : undefined }, [opt])
      )),
      el("div", { class: "panel-info-right" }, [
        el("select", {
          class: "panel-info-select",
          onchange: (e) => { nemaRating = e.target.value; render(); },
        }, ["NEMA-1", "NEMA-3R", "NEMA-4", "NEMA-4X", "NEMA-12"].map((opt) =>
          el("option", { value: opt, selected: opt === nemaRating ? "selected" : undefined }, [opt])
        )),
        el("select", {
          class: "panel-info-select",
          onchange: (e) => { giGauge = e.target.value; render(); },
        }, ["12", "14", "16"].map((opt) =>
          el("option", { value: opt, selected: opt === giGauge ? "selected" : undefined }, ["GI#" + opt])
        )),
      ]),
    ]);
    if (panelType !== "Cable Tray" && panelType !== "Gutter") {
      wrap.appendChild(enclosureBar);
    }

    // Main breaker section
    const mainSection = el("div", { class: "section", id: "sec-main", "data-nav": "Main breaker" }, [
      el("h2", {}, ["Main breaker"]),
      el("p", { class: "sub" }, ["The incoming feed for this panel."]),
      el("div", { class: "card" }, [
        el("table", { class: "breaker-table" }, [
          el("thead", {}, [
            el("tr", {}, [
              el("th", {}, ["Brand"]),
              el("th", {}, ["AT"]),
              el("th", {}, ["Poles"]),
              el("th", {}, ["Model"]),
              el("th", { class: "num" }, ["Qty"]),
              el("th", { class: "num" }, ["Price"]),
            ]),
          ]),
          el("tbody", {}, [
            renderBreakerRow(main, (next) => {
              main = next;
              render();
            }),
          ]),
        ]),
      ]),
    ]);
    if (!isTrayOrGutter()) wrap.appendChild(mainSection);

    // Branch breakers section
    const branchRows = activeBranches().map((row, idx) =>
      renderBreakerRow(
        row,
        (next) => {
          branches = branches.map((r, i) => (i === idx ? next : r));
          if (!neutralBarManual) needsNeutralBar = neutralBarRecommended();
          render();
        },
        {
          circuitNo: idx + 1,
          showSpare: true,
          onDuplicate: () => {
            branches = [...branches.slice(0, idx + 1), { ...row }, ...branches.slice(idx + 1)];
            if (!neutralBarManual) needsNeutralBar = neutralBarRecommended();
            render();
          },
          onRemove: () => {
            branches = branches.filter((_, i) => i !== idx);
            if (!neutralBarManual) needsNeutralBar = neutralBarRecommended();
            render();
          },
        }
      )
    );

    const branchSection = el("div", { class: "section", id: "sec-branches", "data-nav": "Branches" }, [
      el("div", { class: "section-title-row" }, [
        el("h2", {}, ["Branch breakers"]),
        el("span", { class: "count" }, [
          (panelType === "ECB" ? 0 : branches.length) +
            " circuit" +
            ((panelType === "ECB" ? 0 : branches.length) !== 1 ? "s" : ""),
        ]),
      ]),
      el("p", { class: "sub" }, ["Every circuit fed from this panel."]),
      el("div", { class: "card" }, [
        el("table", { class: "breaker-table" }, [
          el("thead", {}, [
            el("tr", {}, [
              el("th", { class: "narrow" }, ["#"]),
              el("th", {}, ["Brand"]),
              el("th", {}, ["AT"]),
              el("th", {}, ["Poles"]),
              el("th", {}, ["Model"]),
              el("th", { class: "narrow" }, ["Spare"]),
              el("th", { class: "narrow" }, ["Space"]),
              el("th", { class: "num" }, ["Qty"]),
              el("th", { class: "num" }, ["Price"]),
              el("th", { class: "narrow" }, [""]),
            ]),
          ]),
          el(
            "tbody",
            {},
            panelType !== "ECB" && branches.length
              ? branchRows
              : [
                  el("tr", {}, [
                    el("td", { colspan: "9", class: "empty-state" }, ["No branch breakers yet."]),
                  ]),
                ]
          ),
        ]),
        el("div", { class: "add-row" }, [
          el(
            "button",
            {
              class: "add-btn",
              disabled: panelType === "ECB" ? "disabled" : undefined,
              onclick: () => {
                if (panelType === "ECB") return;
                // A new circuit starts with the brand you used last, saving a click.
                const lastBrand = (branches[branches.length - 1] || {}).brand || "";
                branches = [...branches, { ...emptyRow(), brand: lastBrand }];
                render();
              },
            },
            [plusIcon(), panelType === "ECB" ? "Branch breakers disabled for ECB" : "Add branch breaker"]
          ),
        ]),
        panelType !== "ECB" ? renderQuickAdd() : null,
      ]),
    ]);
    if (!isTrayOrGutter()) wrap.appendChild(branchSection);

    // Tray / Gutter dimensions section (replaces breaker selection entirely
    // for these two panel types — no main, no branches, just L x W x H).
    if (isTrayOrGutter()) {
      function dimInput(label, value, onChange) {
        return el("label", { class: "po-print-field-label" }, [
          label,
          el("input", {
            class: "po-print-input",
            type: "number",
            min: "0",
            value: String(value),
            oninput: (e) => onChange(parseFloat(e.target.value) || 0),
            onchange: render,
          }),
        ]);
      }

      const trayFields = [
        dimInput("Length (mm)", trayLength, (v) => { trayLength = v; }),
        dimInput("Width (mm)", trayWidth, (v) => { trayWidth = v; }),
        dimInput("Depth (mm)", trayHeight, (v) => { trayHeight = v; }),
      ];

      const traySection = el("div", { class: "section" }, [
        el("h2", {}, [panelType + " dimensions"]),
        el("p", { class: "sub" }, [
          "No breakers for a " + panelType.toLowerCase() + " \u2014 enter the run's length, width, and depth directly.",
        ]),
        el("div", { class: "po-letterhead-editor" }, trayFields),
        panelType === "Gutter" || panelType === "Pull Box"
          ? el("div", { class: "assembly-toggle", style: "margin-top:10px;" }, [
              el("label", { class: "assembly-toggle-label" }, [
                el("input", {
                  type: "checkbox",
                  checked: busbarGutter ? "checked" : undefined,
                  onchange: (e) => {
                    busbarGutter = e.target.checked;
                    render();
                  },
                }),
                el("span", {}, ["Add busbars"]),
              ]),
            ])
          : null,
        (panelType === "Gutter" || panelType === "Pull Box") && busbarGutter
          ? (() => {
              const busbarOptions = [...BUSBARS]
                .sort((a, b) => (a.type === b.type ? Number(a.at) - Number(b.at) : a.type.localeCompare(b.type)))
                .map((b) => ({ key: b.type + "|" + b.at, label: b.type + " " + b.at + "A \u2014 \u20B1" + formatMoney(b.price) + "/6000mm" }));

              const busbarSelect = el(
                "select",
                {
                  class: "po-print-input",
                  onchange: (e) => {
                    busbarGutterKey = e.target.value;
                    render();
                  },
                },
                [
                  el("option", { value: "" }, ["Select a busbar\u2026"]),
                  ...busbarOptions.map((o) =>
                    el("option", { value: o.key, selected: busbarGutterKey === o.key ? "selected" : undefined }, [o.label])
                  ),
                ]
              );

              const gutterBusbarResult = computeBusbarGutterCost();

              return el("div", { style: "margin-top:10px;" }, [
                el("div", { class: "po-letterhead-editor" }, [
                  el("label", { class: "po-print-field-label" }, ["Busbar size", busbarSelect]),
                  dimInput("Busbar length (mm)", busbarGutterLength, (v) => { busbarGutterLength = v; }),
                  dimInput("Number of busbars", busbarGutterQty, (v) => { busbarGutterQty = Math.max(1, Math.round(v)); }),
                  dimInput("Insulator support price (each)", insulatorSupportPrice, (v) => { insulatorSupportPrice = v; }),
                ]),
                el("div", { class: "busbar-lines", style: "margin-top:8px;" }, [
                  el("div", { class: "busbar-line" }, [
                    el("span", {}, ["Insulator supports (2 \u00d7 " + busbarGutterQty + " busbars)"]),
                    el("span", { class: "mono" }, [
                      gutterBusbarResult.insulatorCount + " \u00d7 \u20B1" + formatMoney(insulatorSupportPrice) +
                        " = \u20B1" + formatMoney(gutterBusbarResult.insulatorCost),
                    ]),
                  ]),
                  el("div", { class: "busbar-line" }, [
                    el("span", {}, ["Busbar cost"]),
                    el("span", { class: "mono" }, [
                      !busbarGutterKey
                        ? "select a busbar size"
                        : gutterBusbarResult.busbarCost !== null
                          ? "\u20B1" + formatMoney(gutterBusbarResult.busbarCost)
                          : "no rate for this selection",
                    ]),
                  ]),
                ]),
                el("div", { class: "busbar-total", style: "margin-top:8px;" }, [
                  el("span", {}, ["Busbar gutter total"]),
                  el("span", { class: "mono" }, [
                    !busbarGutterKey
                      ? "select a busbar size"
                      : gutterBusbarResult.cost !== null
                        ? "\u20B1" + formatMoney(gutterBusbarResult.cost)
                        : "no rate for this selection",
                  ]),
                ]),
              ]);
            })()
          : null,
      ]);
      wrap.appendChild(traySection);
    }

    // Busbars
    const totals = computeTotals();
    const toggleRow = el("div", { class: "assembly-toggle" }, [
      el("label", { class: "assembly-toggle-label" }, [
        el("input", {
          type: "checkbox",
          checked: useAssembly ? "checked" : undefined,
          disabled: !totals.assemblyEligible ? "disabled" : undefined,
          onchange: (e) => {
            useAssembly = e.target.checked;
            render();
          },
        }),
        el("span", {}, ["Use assembly instead of busbars (all-MCB panel)"]),
      ]),
      !totals.assemblyEligible
        ? el("span", { class: "assembly-toggle-hint" }, [
            "Available when every branch breaker is MCB and the main breaker is 2 or 3 pole.",
          ])
        : null,
    ]);

    const busbarBody =
      useAssembly && totals.assembly
        ? renderAssemblyBlock(totals.assembly)
        : el("div", { class: "card busbar-card" }, [
            renderMainBusbarBlock(totals.mainBusbar),
            renderBranchBusbarBlock(totals.branchBusbar),
          ]);

    const busbarSection = el("div", { class: "section", id: "sec-busbars", "data-nav": "Busbars" }, [
      el("h2", {}, ["Busbars"]),
      el("p", { class: "sub" }, ["Derived from the selected main and branch breakers."]),
      toggleRow,
      busbarBody,
    ]);
    wrap.appendChild(busbarSection);

    // Mech lugs
    const mechLugsSection = el("div", { class: "section", id: "sec-lugs", "data-nav": "Mech lugs" }, [
      el("h2", {}, ["Mech lugs"]),
      el("p", { class: "sub" }, ["Solved separately for the main breaker and the branch breakers."]),
      el("div", { class: "busbar-grid" }, [
        el("div", {}, [
          el("div", { class: "busbar-subtitle" }, ["Main breaker"]),
          renderMechLugsBlock(totals.mechLugs.main, "Main mech lugs", mainLugMultiplierControl()),
          totals.mechLugs.main.missing > 0
            ? el("div", { class: "warn" }, ["No mech lugs bracket available for the main breaker's AT"])
            : null,
        ]),
        el("div", {}, [
          el("div", { class: "busbar-subtitle" }, ["Branch breakers"]),
          renderMechLugsBlock(totals.mechLugs.branches, "Branch mech lugs"),
          totals.mechLugs.branches.missing > 0
            ? el("div", { class: "warn" }, [
                totals.mechLugs.branches.missing +
                  " circuit" +
                  (totals.mechLugs.branches.missing !== 1 ? "s" : "") +
                  " exceed" +
                  (totals.mechLugs.branches.missing !== 1 ? "" : "s") +
                  " the mech lugs table \u2014 no bracket available for that AT",
              ])
            : null,
        ]),
      ]),
    ]);
    wrap.appendChild(mechLugsSection);

    // Ground lugs, ground busbar & neutral busbar
    const groundSection = el("div", { class: "section", id: "sec-ground", "data-nav": "Grounding" }, [
      el("h2", {}, ["Grounding & neutral"]),
      el("p", { class: "sub" }, ["1 ground lug per breaker, plus ground and neutral busbars."]),
      el("div", { class: "assembly-toggle" }, [
        el("label", { class: "assembly-toggle-label" }, [
          el("input", {
            type: "radio",
            name: "busbar-source-mode",
            checked: busbarSourceMode === "inStock" ? "checked" : undefined,
            onchange: () => {
              busbarSourceMode = "inStock";
              render();
            },
          }),
          el("span", {}, ["In stock (by branch count)"]),
        ]),
        el("label", { class: "assembly-toggle-label" }, [
          el("input", {
            type: "radio",
            name: "busbar-source-mode",
            checked: busbarSourceMode === "custom" ? "checked" : undefined,
            onchange: () => {
              busbarSourceMode = "custom";
              render();
            },
          }),
          el("span", {}, ["Custom busbar (by AT)"]),
        ]),
      ]),
      el("p", { class: "sub" }, [
        "Applies to both ground and neutral busbars. The box's neutral insulator/ground-stand allowance always applies regardless of this setting.",
      ]),
      el("div", { class: "assembly-toggle" }, [
        el("label", { class: "assembly-toggle-label" }, [
          el("input", {
            type: "checkbox",
            checked: needsNeutralBar ? "checked" : undefined,
            onchange: (e) => {
              needsNeutralBar = e.target.checked;
              neutralBarManual = true;
              render();
            },
          }),
          el("span", {}, ["This panel needs a neutral bar"]),
        ]),
        el("span", { class: "assembly-toggle-hint" }, [
          "for 400V supply or 1P branches",
        ]),
      ]),
      el("div", { class: "busbar-grid" }, [
        el("div", {}, [
          renderGroundLugsBlock(totals.groundLugs),
          totals.groundLugs.missing > 0
            ? el("div", { class: "warn" }, [
                totals.groundLugs.missing +
                  " circuit" +
                  (totals.groundLugs.missing !== 1 ? "s" : "") +
                  " exceed" +
                  (totals.groundLugs.missing !== 1 ? "" : "s") +
                  " the mech lugs table \u2014 needs a manual quote",
              ])
            : null,
        ]),
        el("div", {}, [renderGroundBusbarBlock(totals.groundBusbar)]),
      ]),
      el("div", { style: "margin-top:14px;" }, [renderNeutralBusbarBlock(totals.neutralBusbar)]),
    ]);
    if (panelType !== "Cable Tray") wrap.appendChild(groundSection);

    // Box dimensions
    const boxSection = el("div", { class: "section", id: "sec-box", "data-nav": "Box" }, [
      el("h2", {}, ["Box dimensions"]),
      isTrayOrGutter()
        ? el("p", { class: "sub" }, ["Using the length/width/height entered above."])
        : el("p", { class: "sub" }, ["Estimated enclosure length, width, and depth from the main breaker, branches, and clearance table."]),
      isTrayOrGutter() ? null : renderBoxDimensionsBlock(totals.boxDimensions),
      !isTrayOrGutter() && totals.boxDimensions && totals.boxDimensions.exceedsTable
        ? el("div", { class: "warn" }, ["Main or branch AT exceeds the clearance table \u2014 needs a manual quote."])
        : null,
      el("div", { style: "margin-top:14px;" }, [renderSteelSheetBlock(totals.steelSheets)]),
      renderCostingBlock(totals),
    ]);
    wrap.appendChild(boxSection);

    // ATS/MTS price (only when that panel type is selected)
    if (totals.atsMts) {
      const atsMtsSection = el("div", { class: "section" }, [
        el("h2", {}, [panelType === "MTS/ MTS MDP" ? "MTS price" : "ATS price"]),
        el("p", { class: "sub" }, [
          panelType === "MTS/ MTS MDP"
            ? "Bending cost from the ATS/MTS table's total length, at the main breaker's own busbar price."
            : "Bending cost, plus controller and accessories, from the ATS/MTS table.",
        ]),
        renderAtsMtsBlock(totals.atsMts),
        totals.atsMts.exceedsTable
          ? el("div", { class: "warn" }, ["Main breaker's AT/pole combination isn't in the ATS/MTS table \u2014 needs a manual quote."])
          : null,
      ]);
      wrap.appendChild(atsMtsSection);
    }

    // Receipt
    const surchargeActive =
      (totals.mainBusbar && totals.mainBusbar.surcharge) ||
      (totals.branchBusbar && totals.branchBusbar.surcharge);
    const groundCost = totals.groundLugs.cost + totals.groundBusbarCharged;
    const neutralCost = totals.neutralBusbarCharged;
    const receipt = computeReceipt(totals.cost);

    function adjustRow(label, mode, value, onModeChange, onValueChange, amountLabel) {
      return el("div", { class: "receipt-adjust-row" }, [
        el("span", { class: "receipt-adjust-label" }, [label]),
        el(
          "select",
          { class: "receipt-adjust-select", onchange: (e) => onModeChange(e.target.value) },
          [
            el("option", { value: "percent", selected: mode === "percent" ? "selected" : undefined }, ["%"]),
            el("option", { value: "flat", selected: mode === "flat" ? "selected" : undefined }, ["\u20B1"]),
          ]
        ),
        el("input", {
          type: "number",
          class: "receipt-adjust-input",
          value: String(value),
          // Do not rerender while the field is being edited; replacing the input
          // on every keystroke causes focus and scroll position to jump.
          onchange: (e) => onValueChange(parseFloat(e.target.value) || 0),
        }),
        el("span", { class: "receipt-adjust-amount" }, [amountLabel]),
      ]);
    }

    const receiptCard = el("div", { class: "card receipt" }, [
      el("div", { class: "receipt-title" }, ["Estimate"]),

      el("div", { class: "receipt-line" }, [
        el("span", {}, ["Breakers selected"]),
        el("span", { class: "mono" }, [String(totals.circuitCount)]),
      ]),
      totals.missing > 0
        ? el("div", { class: "warn" }, [
            totals.missing + " model" + (totals.missing !== 1 ? "s" : "") + " need a price quote",
          ])
        : null,

      el(
        "div",
        { class: "receipt-items" },
        (() => {
          // Each breaker line renders as 3 rows, receipt-style:
          //  1. Brand/model descriptor  ---  unit price
          //  2. "quantity"              ---  x N
          //  3. (blank)                 ---  line total
          // Main lines render directly under a "Main:" header; every
          // Branch line groups under one shared "Branch:" header instead
          // of repeating "Branch N:" per line.
          function breakerGroup(line) {
            const descriptor = line.brand + " " + line.model + " (" + line.at + "A, " + line.poles + "P)";
            const unitPriceText = line.space ? "SPACE" : line.spare ? "SPARE" : line.unitPrice === null ? "NO PRICE" : formatMoney(line.unitPrice);
            const totalText = line.space ? "SPACE" : line.spare ? "SPARE" : line.unitPrice === null ? "NO PRICE" : formatMoney(line.lineCost);
            return el("div", { class: "receipt-breaker-group" }, [
              el("div", { class: "receipt-breaker-row name-row" }, [
                el("span", { class: "receipt-breaker-title" }, [descriptor]),
                el("span", { class: "mono" }, [unitPriceText]),
              ]),
              el("div", { class: "receipt-breaker-row qty-row" }, [
                el("span", { class: "receipt-qty-label" }, ["quantity"]),
                el("span", { class: "mono" }, ["\u00d7" + line.qty]),
              ]),
              el("div", { class: "receipt-breaker-row total-row" }, [
                el("span", {}, [""]),
                el("span", { class: "mono" }, [totalText]),
              ]),
            ]);
          }

          const mainLines = totals.breakerLines.filter((l) => l.label.startsWith("Main"));
          const branchLines = totals.breakerLines.filter((l) => !l.label.startsWith("Main"));

          return [
            mainLines.length ? el("div", { class: "receipt-section-label" }, ["Main:"]) : null,
            ...mainLines.map((l) => breakerGroup(l)),
            branchLines.length ? el("div", { class: "receipt-section-label" }, ["Branches:"]) : null,
            ...branchLines.map((l) => breakerGroup(l)),
          ];
        })()
      ),

      el("div", { class: "receipt-line subtotal" }, [
        el("span", {}, ["Total Breaker cost"]),
        el("span", { class: "mono" }, ["\u20B1" + formatMoney(totals.breakersCost)]),
      ]),

      el("div", { class: "receipt-line" }, [
        el("span", {}, ["Busbar (+20%)"]),
        el("span", { class: "mono" }, ["\u20B1" + formatMoney(totals.busbarTotal)]),
      ]),
      surchargeActive
        ? el("div", { class: "warn" }, ["\u2265315A branch present \u2014 main \u00d71.3, branch \u00d72 applied"])
        : null,

      el("div", { class: "receipt-line" }, [
        el("span", {}, ["Mech lugs"]),
        el("span", { class: "mono" }, ["\u20B1" + formatMoney(totals.mechLugs.cost)]),
      ]),
      el("div", { class: "receipt-line" }, [
        el("span", {}, ["Ground (lugs + busbar)"]),
        el("span", { class: "mono" }, ["\u20B1" + formatMoney(groundCost)]),
      ]),
      el("div", { class: "receipt-line" }, [
        el("span", {}, ["Neutral busbar"]),
        el("span", { class: "mono" }, ["\u20B1" + formatMoney(neutralCost)]),
      ]),
      totals.busbarGutterCost && totals.busbarGutterCost.cost !== null
        ? el("div", { class: "receipt-line" }, [
            el("span", {}, ["Busbar gutter (busbars + insulators)"]),
            el("span", { class: "mono" }, ["\u20B1" + formatMoney(totals.busbarGutterCost.cost)]),
          ])
        : null,
      totals.atsMts
        ? el("div", { class: "receipt-line" }, [
            el("span", {}, [panelType === "MTS/ MTS MDP" ? "MTS price" : "ATS price"]),
            el("span", { class: "mono" }, ["\u20B1" + formatMoney(totals.atsMts.cost)]),
          ])
        : null,
      totals.boxPrice
        ? el("div", { class: "receipt-line" }, [
            el("span", {}, ["Box price"]),
            el("span", { class: "mono" }, ["\u20B1" + formatMoney(totals.boxPrice)]),
          ])
        : null,

      el("div", { class: "receipt-line subtotal" }, [
        el("span", {}, ["Subtotal"]),
        el("span", { class: "mono" }, ["\u20B1" + formatMoney(receipt.subtotal)]),
      ]),

      adjustRow(
        "Calibrated profit",
        profitMode,
        profitValue,
        (v) => { profitMode = v; render(); },
        (v) => { profitValue = v; render(); },
        "+\u20B1" + formatMoney(receipt.profitAmount)
      ),
      adjustRow(
        "Applied discount",
        discountMode,
        discountValue,
        (v) => { discountMode = v; render(); },
        (v) => { discountValue = v; render(); },
        "\u2212\u20B1" + formatMoney(receipt.discountAmount)
      ),

      el("div", { class: "receipt-line grand-total" }, [
        el("span", {}, ["Grand total"]),
        el("span", { class: "mono" }, ["\u20B1" + formatMoney(receipt.grandTotal)]),
      ]),
    ]);
    // (the receipt is shown in the Estimate side panel, added at the end of render)

    // Save to PO
    const editingId = window.getPOEditingId ? window.getPOEditingId() : null;
    const warnings = collectWarnings(totals);
    if (poConfirmingIncomplete && !warnings.length) poConfirmingIncomplete = false; // fixed while the prompt was open
    const confirming = poConfirmingIncomplete;
    const savedAmount = Math.ceil(receipt.grandTotal - 1e-9).toLocaleString("en-PH", { maximumFractionDigits: 0 });

    async function runSave() {
      poConfirmingIncomplete = false;
      try {
        if (!window.savePOItem) throw new Error("PO tool is not available");
        await window.savePOItem(poItemName);
        poSaveOk = true;
        markDraftSaved();
        poSaveMessage =
          (editingId !== null
            ? "Updated PO line item."
            : window.getActivePOName ? "Saved to \u201c" + window.getActivePOName() + "\u201d." : "Saved to PO Creation Tool.") +
          (warnings.length ? " Marked incomplete \u2014 manual quote needed." : "");
      } catch (err) {
        console.error("Save to PO failed.", err);
        poSaveOk = false;
        poSaveMessage = "Could not save: " + (err && err.message ? err.message : "unknown error");
      }
      render();
    }

    const poSection = el("div", { class: "section", id: "sec-save", "data-nav": "Save to PO" }, [
      el("h2", {}, ["Save to PO"]),
      editingId !== null
        ? el("p", { class: "sub" }, ["Editing PO line item #" + editingId + ". Saving will update it in place."])
        : el("p", { class: "sub" }, [
            window.getActivePOName
              ? "Saving to PO: \u201c" + window.getActivePOName() + "\u201d. Switch POs in the PO Creation Tool tab."
              : "Save this configuration as a line item in the PO Creation Tool.",
          ]),
      el("div", { class: "po-save-row" }, [
        el("span", { class: "po-save-hint" }, ["Name the panel in the bar at the top of the page."]),
        el(
          "button",
          {
            class: "add-btn",
            disabled: confirming ? "disabled" : undefined,
            onclick: async () => {
              if (warnings.length) {
                poSaveMessage = "";
                poConfirmingIncomplete = true;
                render();
                return;
              }
              await runSave();
            },
          },
          [editingId !== null ? "Update PO line item" : "+ Save to PO"]
        ),
        editingId !== null
          ? el(
              "button",
              {
                class: "toolbar-btn",
                onclick: () => {
                  if (window.cancelPOEdit) window.cancelPOEdit();
                  poSaveMessage = "";
                  render();
                },
              },
              ["Cancel edit"]
            )
          : null,
      ]),
      confirming
        ? el("div", { class: "po-incomplete-box", role: "alert" }, [
            el("div", { class: "po-incomplete-title" }, ["\u26A0 This estimate is incomplete:"]),
            el("ul", { class: "po-incomplete-list" }, warnings.map((t) => el("li", {}, [t]))),
            el("div", { class: "po-incomplete-note" }, ["Saving will store \u20B1" + savedAmount + " without these items."]),
            el("div", { class: "po-incomplete-actions" }, [
              el("button", { class: "add-btn", onclick: runSave }, ["Save anyway"]),
              el("button", { class: "toolbar-btn", onclick: () => { poConfirmingIncomplete = false; render(); } }, ["Cancel"]),
            ]),
          ])
        : null,
      poSaveMessage ? el("div", { class: "po-save-message" }, [poSaveMessage]) : null,
      poSaveMessage && poSaveOk
        ? el("div", { class: "po-save-next" }, [
            el("button", { type: "button", class: "add-btn", onclick: () => resetBuilder({ quiet: true }) }, ["+ Start a new panel"]),
            el("button", { type: "button", class: "toolbar-btn", onclick: () => { if (window.switchPage) window.switchPage("po"); } }, ["View the PO"]),
          ])
        : null,
    ]);
    wrap.appendChild(poSection);

    // Sticky summary bar + section chips, built last because they need the totals.
    const saveFlow = () => {
      if (warnings.length) {
        poSaveMessage = "";
        poConfirmingIncomplete = true;
        render();
        const t = document.getElementById("sec-save");
        if (t && t.scrollIntoView) t.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      runSave();
    };
    const summaryBar = renderSummaryBar(totals, receipt, warnings, resolveRowData(main), saveFlow, editingId);
    const sectionNav = renderSectionNav(wrap);
    header.after(summaryBar);
    if (sectionNav) summaryBar.after(sectionNav);

    const sidebar = renderEstimateSidebar(receiptCard, warnings);
    const layout = el("div", { class: "bld-layout" + (estimateOpen ? " sidebar-open" : "") }, [
      wrap,
      sidebar,
      el("div", { class: "bld-backdrop", onclick: () => setEstimateOpen(false) }),
      el("button", {
        type: "button",
        class: "bld-edge-tab",
        id: "bld-edge-tab",
        "aria-label": "Show the estimate",
        onclick: () => setEstimateOpen(true),
      }, [
        el("span", { class: "bld-edge-label" }, ["\u25C2 Estimate"]),
        el("span", { class: "bld-edge-amount mono" }, ["\u20B1" + formatMoney(receipt.grandTotal)]),
      ]),
    ]);
    app.appendChild(layout);
    const newBody = document.getElementById("bld-sidebar-body");
    if (newBody) newBody.scrollTop = sidebarScroll;
    scheduleDraftSave();
  }

  function zapIcon() {
    return el("span", {
      html: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>',
      style: "display:inline-flex;vertical-align:middle;margin-right:6px;",
    });
  }

  function plusIcon() {
    return el("span", {
      html: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>',
      style: "display:inline-flex;vertical-align:middle;margin-right:4px;",
    });
  }

  function lineDiagramSvg() {
    const span = el("span", {
      html: `<svg width="132" height="46" viewBox="0 0 132 46" fill="none">
        <path d="M4 23H30" stroke="#4A5157" stroke-width="1.5" />
        <rect x="30" y="14" width="18" height="18" stroke="#C1501C" stroke-width="1.5" />
        <path d="M48 23H62" stroke="#4A5157" stroke-width="1.5" />
        <path d="M62 23V8M62 23V38" stroke="#4A5157" stroke-width="1.5" />
        <path d="M62 8H128M62 38H128" stroke="#4A5157" stroke-width="1.5" />
        <rect x="72" y="2" width="12" height="12" stroke="#6B7B72" stroke-width="1.3" />
        <rect x="72" y="32" width="12" height="12" stroke="#6B7B72" stroke-width="1.3" />
        <rect x="106" y="2" width="12" height="12" stroke="#6B7B72" stroke-width="1.3" />
        <rect x="106" y="32" width="12" height="12" stroke="#6B7B72" stroke-width="1.3" />
      </svg>`,
    });
    return span;
  }

  // On narrow screens the Estimate is a slide-over panel; Esc closes it.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !estimateOpen || window.innerWidth >= SIDEBAR_DOCK_WIDTH) return;
    if (app.style.display === "none") return;
    setEstimateOpen(false);
  });

  window.DBReady.then(() => {
    const draft = readDraft();
    if (draft) { // drafts are only stored when there is something in them
      window.loadBuilderConfig(draft.config);
      if (draft.name) poItemName = draft.name;
      render();
      bldToast("Restored the panel you were building.", { label: "Start new", run: () => resetBuilder({ keepName: true, quiet: true }) });
      return;
    }
    applyBoxPricingDefaults(panelType);
    render();
  }).catch((err) => window.reportDBError(err));
  window.resetBuilder = resetBuilder;
  window.renderBuilder = render;
  window.refreshBoxPricingDefaults = function () {
    applyBoxPricingDefaults(panelType);
    render();
  };

  // ---- PO tool bridge ----
  // Snapshot everything the PO page needs to build a description + price,
  // without duplicating the breaker-matching logic here.
  window.getBuilderConfig = function () {
    const mainResolved = resolveRowData(main);
    const branchesResolved = activeBranches().map((sel) => ({ sel: { ...sel }, rowData: resolveRowData(sel) }));
    const totals = computeTotals();
    const receipt = computeReceipt(totals.cost);
    const warnings = collectWarnings(totals);
    return {
      warnings, incomplete: warnings.length > 0,
      main: { ...main },
      branches: branches.map((b) => ({ ...b })),
      useAssembly, mainLugMultiplier, panelType, supplyVoltage, needsNeutralBar, busbarSourceMode,
      trayLength, trayWidth, trayHeight, busbarGutter, busbarGutterKey, busbarGutterLength, busbarGutterQty, insulatorSupportPrice,
      profitMode, profitValue, discountMode, discountValue,
      mountingType, nemaRating, giGauge, boxPrice, steelSheetPrice, materialLossPct,
      boxSafetyFactor,
      laserRate, laserMode, laserFlat, powderCoatRate, powderMode, powderFlat, laborMode, laborRatePerUnit, laborHours, laborRatePerHour,
      mainResolved, branchesResolved,
      supplyDescriptionText: supplyDescription(supplyVoltage, mainResolved ? mainResolved.poles : null),
      grandTotal: receipt.grandTotal,
    };
  };

  window.loadBuilderConfig = function (config) {
    if (!config) return;
    main = { ...emptyRow(), ...(config.main || {}) };
    panelType = config.panelType || "MDP";
    if (panelType === "ATS/ATS MDP" || panelType === "MTS/ MTS MDP") main.qty = 2;
    applyBoxPricingDefaults(panelType);
    branches = panelType === "ECB" || isTrayOrGutter() ? [] : (config.branches || []).map((b) => ({ ...b }));
    trayLength = config.trayLength || 0;
    trayWidth = config.trayWidth || 0;
    trayHeight = config.trayHeight || 0;
    busbarGutter = !!config.busbarGutter;
    busbarGutterKey = config.busbarGutterKey || "";
    busbarGutterLength = config.busbarGutterLength || 0;
    busbarGutterQty = config.busbarGutterQty || 1;
    insulatorSupportPrice = config.insulatorSupportPrice || 250;
    useAssembly = !!config.useAssembly;
    mainLugMultiplier = config.mainLugMultiplier || 1;
    supplyVoltage = config.supplyVoltage || 230;
    needsNeutralBar =
      config.needsNeutralBar !== undefined ? config.needsNeutralBar : neutralBarRecommended();
    neutralBarManual = needsNeutralBar !== neutralBarRecommended();
    busbarSourceMode = config.busbarSourceMode || "custom";
    profitMode = config.profitMode || "percent";
    profitValue = config.profitValue || 0;
    discountMode = config.discountMode || "percent";
    discountValue = config.discountValue || 0;
    mountingType = config.mountingType || "SURFACE MOUNTED";
    nemaRating = config.nemaRating || "NEMA-1";
    giGauge = config.giGauge || "16";
    if (config.boxPrice !== undefined) boxPrice = config.boxPrice;
    if (config.boxSafetyFactor !== undefined) {
      const factor = Number(config.boxSafetyFactor);
      if (Number.isFinite(factor) && factor >= 1) {
        // In-memory only: loading a saved quote must not overwrite the
        // user's stored default safety factor for this panel type.
        boxSafetyFactor = factor;
      } else {
        console.error("Unable to load quotation: invalid box safety factor.", config.boxSafetyFactor);
      }
    }
    steelSheetPrice =
      config.steelSheetPrice !== undefined ? config.steelSheetPrice : DEFAULT_STEEL_SHEET_PRICE;
    if (config.laserRate !== undefined) laserRate = config.laserRate;
    if (config.powderCoatRate !== undefined) powderCoatRate = config.powderCoatRate;
    if (config.laserMode !== undefined) laserMode = config.laserMode === "flat" ? "flat" : "rate";
    if (config.laserFlat !== undefined) laserFlat = config.laserFlat;
    if (config.powderMode !== undefined) powderMode = config.powderMode === "flat" ? "flat" : "rate";
    if (config.powderFlat !== undefined) powderFlat = config.powderFlat;
    if (config.laborMode !== undefined) laborMode = config.laborMode === "perHour" ? "perHour" : "perUnit";
    if (config.laborRatePerUnit !== undefined) laborRatePerUnit = config.laborRatePerUnit;
    if (config.laborHours !== undefined) laborHours = config.laborHours;
    if (config.laborRatePerHour !== undefined) laborRatePerHour = config.laborRatePerHour;
    if (config.materialLossPct !== undefined) materialLossPct = config.materialLossPct;
    poConfirmingIncomplete = false;
    poSaveMessage = "";
    render();
  };

  window.setPOItemName = function (name) {
    poItemName = name || "PANEL BOARD";
    render();
  };
})();
