(function () {
  const root = document.getElementById("po-app");
  let quotations = [];
  let editingId = null;
  let showPreview = false;
 
  const LETTERHEAD = {
    companyName: "CONTROLS ENGINEERING SERVICES",
    address: "RIMA-RIZAL ST., CITY PROPER, ILOILO CITY",
    phone: "Phone: 09094125826/09770182397",
    email: "Email: jncontrolsengineeringservices@gmail.com",
  };

  const defaultPrintHeader = {
    subject: "SUPPLY OF PANEL BOARDS",
    attention: "PROCUREMENT",
    company: "",
    project: "",
    reference: "",
    date: new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }),
  };
  let printHeader;
  try {
    // The date is never restored from storage, so each session starts with today's date.
    const savedHeader = JSON.parse(localStorage.getItem("po_print_header") || "{}");
    delete savedHeader.date;
    printHeader = { ...defaultPrintHeader, ...savedHeader };
  } catch (error) {
    printHeader = { ...defaultPrintHeader };
  }
  const defaultPrintFooter = {
    deliveryAddress: "Free Delivery within Iloilo City, OUTSIDE ILOILO CITY IS NOT INCLUDED",
    leadTime: "10-12 business days",
    paymentTerms: "50% down payment upon confirmation of order. The remaining 50% balance is due prior to delivery.",
    warranty: "The equipment is covered by a one-year warranty, commencing upon delivery and on-site acceptance by the client.",
    paymentMethod: "Cash, Bank Deposit or GCash",
    bank: "METROBANK",
    accountName: "JN CONTROLS ENGINEERING SERVICES",
    accountNumber: "2993299174728",
    gcash: "NICO JOHN SEASAT, 09663594449",
    signatureImage: "",
    preparedBy: "ENGR. NICO JOHN SEASAT",
    preparedTitle: "Manager",
    preparedCompany: "JN CONTROLS ENGINEERING SERVICES",
    approvedBy: "",
    approvedTitle: "",
  };
  let printFooter;
  try {
    const savedFooter = JSON.parse(localStorage.getItem("po_print_footer") || "null");
    printFooter = savedFooter && typeof savedFooter === "object"
      ? { ...defaultPrintFooter, ...savedFooter }
      : { ...defaultPrintFooter };
    // Older saved copies still hold the previous default wording; swap those for the new defaults.
    const OLD_DEFAULTS = {
      deliveryAddress: ["Iloilo City, outside of Iloilo is NOT INCLUDED"],
      leadTime: ["20\u201330 days upon receipt of the 50% down payment."],
      paymentMethod: ["Cash or Bank Deposit"],
    };
    Object.entries(OLD_DEFAULTS).forEach(([key, olds]) => {
      if (olds.includes(printFooter[key])) printFooter[key] = defaultPrintFooter[key];
    });
  } catch (error) {
    printFooter = { ...defaultPrintFooter };
  }

  function savePrintHeader() {
    const { date, ...persisted } = printHeader; 
    localStorage.setItem("po_print_header", JSON.stringify(persisted));
  }

  function savePrintFooter() {
    localStorage.setItem("po_print_footer", JSON.stringify(printFooter));
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (k === "class") node.className = v;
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

  // Peso amounts on the PO are always rounded UP to a whole number.
  function roundUp(n) {
    return Math.ceil(Number(n || 0) - 1e-9);
  }

  function formatMoney(n) {
    return Number(n || 0).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  }

  // Quotation validity date = the header date + 30 days. Falls back to
  // today if the header date field can't be parsed as a date.
  function addDays(dateStr, days) {
    let d = new Date(dateStr);
    if (isNaN(d.getTime())) d = new Date();
    d.setDate(d.getDate() + days);
    return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  }

  // Builds the multi-line item description from a builder config snapshot
  // (see window.getBuilderConfig in app.js). `name` replaces the generic
  // "PANEL BOARD" title line.
  function buildDescriptionLines(config, name) {
    const lines = [];

    const isTrayType = ["Cable Tray", "Gutter", "Pull Box"].includes(config.panelType);
    if (isTrayType) {
      // Title line: the item name, or the box type when the name is still the
      // generic "PANEL BOARD" default (no panel board is being sold here).
      const typeLabel = config.panelType.toUpperCase();
      const title = name && name !== "PANEL BOARD" ? name : typeLabel;
      lines.push(title);
      if (title !== typeLabel) lines.push(typeLabel);
      // trayHeight holds the box depth (builder label: "Depth (mm)").
      lines.push(
        "DIMENSIONS (L x W x D): " + (config.trayLength || 0) + " x " + (config.trayWidth || 0) + " x " + (config.trayHeight || 0) + " MM"
      );
      if (config.busbarGutter && config.busbarGutterKey && config.panelType !== "Cable Tray") {
        const [bType, bAt] = config.busbarGutterKey.split("|");
        const bar = (typeof BUSBARS !== "undefined" ? BUSBARS : []).find((b) => b.type === bType && Number(b.at) === Number(bAt));
        // "6MM X 25MM X 20FT (...)" -> "6MM X 25MM"; no breaker rating is shown.
        const sizeMatch = bar && bar.needed ? String(bar.needed).match(/^(.*?)\s*X\s*20FT/i) : null;
        const barSize = sizeMatch ? sizeMatch[1] : bar && bar.needed ? bar.needed : "BUSBAR";
        lines.push(
          "WITH BUSBAR: " + config.busbarGutterQty + "EA- " + barSize + ", " + (config.busbarGutterLength || 0) + " MM LONG"
        );
      }
      return lines;
    }

    lines.push(name || "PANEL BOARD");

    lines.push(config.supplyVoltage + "V, " + config.supplyDescriptionText);
    lines.push(config.mountingType);
    lines.push(config.nemaRating + ", GI#" + config.giGauge);

    lines.push("MAIN:");
    if (config.mainResolved) {
      const m = config.mainResolved;
      lines.push(
        ((config.main && config.main.qty) || 1) + "EA- " + m.at + "AT, " + m.frame + "AF, " + m.poles + "P, " + m.kaic + "KAIC, " + m.model + " (" + m.type + ")"
      );
    } else {
      lines.push("(no main breaker selected)");
    }

    // ECB is a single enclosed breaker: no branches section at all.
    if (config.panelType === "ECB") return lines;

    lines.push("BRANCHES:");
    const branchLines = (config.branchesResolved || []).filter((b) => b.rowData);
    if (branchLines.length) {
      branchLines.forEach((b) => {
        const r = b.rowData;
        // SPACE = empty slot: the ampere trip is left out. SPARE = breaker kept as a spare.
        const isSpace = !!b.sel.space;
        const spareTag = isSpace ? " (SPACE)" : b.sel.spare ? " (SPARE)" : "";
        lines.push(
          b.sel.qty + "EA- " + (isSpace ? "" : r.at + "AT, ") + r.frame + "AF, " + r.poles + "P, " + r.kaic + "KAIC, " + r.model + " (" + r.type + ")" + spareTag
        );
      });
    } else {
      lines.push("(no branch breakers selected)");
    }

    return lines;
  }

  // Renders a description block as <pre>, bolding the panel name (first line,
  // when `boldFirst` is set) and the "MAIN:" / "BRANCHES:" headings.
  function renderDescription(text, boldFirst) {
    const lines = String(text || "").split("\n");
    const children = [];
    lines.forEach((line, i) => {
      const isBold = (boldFirst && i === 0) || line === "MAIN:" || line === "BRANCHES:";
      children.push(isBold ? el("strong", {}, [line]) : line);
      if (i < lines.length - 1) children.push("\n");
    });
    return el("pre", {}, children);
  }

  // Downscales an uploaded signature so it stays small in localStorage.
  function readSignatureFile(file, done) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 600 / img.width, 200 / img.height);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        done(canvas.toDataURL("image/png"));
      };
      img.onerror = () => window.alert("Could not read that image.");
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  async function refreshQuotations() {
    quotations = await DBops.listQuotations();
  }

  function editQuotation(q) {
    editingId = q.id;
    if (window.loadBuilderConfig) window.loadBuilderConfig(q.config);
    if (window.setPOItemName) window.setPOItemName(q.name || "PANEL BOARD");
    if (window.switchPage) window.switchPage("builder");
  }

  async function deleteQuotation(id) {
    if (!window.confirm("Delete this PO line item? This can't be undone.")) return;
    await DBops.deleteQuotation(id);
    if (editingId === id) editingId = null;
    await refreshQuotations();
    render();
  }

  async function updateQty(q, newQty) {
    const qty = Math.max(1, parseInt(newQty, 10) || 1);
    await DBops.updateQuotation(q.id, { ...q, qty });
    await refreshQuotations();
    render();
  }

  // Renaming rebuilds the description's title line from the item's own
  // saved config, so the rest of the spec block stays intact.
  async function renameQuotation(q, newName) {
    const name = newName || "PANEL BOARD";
    const description = buildDescriptionLines(q.config, name).join("\n");
    await DBops.updateQuotation(q.id, { ...q, name, description });
    await refreshQuotations();
    render();
  }

  function renderRow(q, index) {
    const totalCost = q.qty * roundUp(q.unitCost);
    const isEditing = editingId === q.id;
    const descriptionBody = String(q.description || "").split("\n").slice(1).join("\n");

    return el("tr", { class: isEditing ? "po-row-editing" : undefined }, [
      el("td", { class: "po-item-no" }, [String(index + 1)]),
      el("td", { class: "po-description" }, [
        el("input", {
          class: "po-name-input",
          type: "text",
          value: q.name || "PANEL BOARD",
          onchange: (e) => renameQuotation(q, e.target.value),
        }),
        Array.isArray(q.warnings) && q.warnings.length
          ? el("div", { class: "po-warn" }, [
              el("div", { class: "po-warn-tag" }, ["\u26A0 Incomplete \u2013 manual quote needed"]),
              el("ul", { class: "po-warn-list" }, q.warnings.map((t) => el("li", {}, [t]))),
            ])
          : null,
        renderDescription(descriptionBody, false),
      ]),
      el("td", { class: "po-qty" }, [
        el("input", {
          type: "number",
          min: "1",
          value: String(q.qty),
          onchange: (e) => updateQty(q, e.target.value),
        }),
      ]),
      el("td", { class: "po-unit" }, [q.unit]),
      el("td", { class: "po-cost mono" }, ["\u20B1" + formatMoney(roundUp(q.unitCost))]),
      el("td", { class: "po-cost mono" }, ["\u20B1" + formatMoney(totalCost)]),
      el("td", { class: "po-actions" }, [
        el("button", { class: "toolbar-btn", onclick: () => editQuotation(q) }, ["Edit"]),
        el("button", { class: "toolbar-btn po-delete-btn", onclick: () => deleteQuotation(q.id) }, ["Delete"]),
      ]),
    ]);
  }

  // Static, print-only rendering of the same data — plain text instead of
  // inputs/buttons, plus the header/footer. Kept in sync on every render()
  // and shown only by the @media print rules in styles.css.
  function renderPrintSheet(grandTotal, livePreview) {
    const validityDate = addDays(printHeader.date, 30);
    const rows = quotations.map((q, i) =>
      el("tr", {}, [
        el("td", { class: "po-item-no" }, [String(i + 1)]),
        el("td", { class: "po-description" }, [renderDescription(q.description, true)]),
        el("td", { class: "po-qty" }, [String(q.qty)]),
        el("td", { class: "po-unit" }, [q.unit]),
        el("td", { class: "po-cost mono" }, ["\u20B1" + formatMoney(roundUp(q.unitCost))]),
        el("td", { class: "po-cost mono" }, ["\u20B1" + formatMoney(q.qty * roundUp(q.unitCost))]),
      ])
    );

    const projectDetails = [
      ["SUBJECT", printHeader.subject],
      ["ATTENTION", printHeader.attention],
      ["COMPANY NAME", printHeader.company],
      ["PROJECT NAME", printHeader.project],
      ["REF. NUMBER", printHeader.reference],
      ["DATE", printHeader.date],
    ].map(([label, value]) =>
      el("div", { class: "po-letterhead-detail" }, [
        el("span", { class: "po-letterhead-label" }, [label + ":"]),
        el("span", {}, [value]),
      ])
    );

    function brandLogo(className) {
      return el("div", { class: className + " brand-logo", role: "img", "aria-label": LETTERHEAD.companyName }, [
        el("span", { class: "brand-logo-mark" }, ["JN"]),
        el("span", { class: "brand-logo-name" }, [
          el("span", {}, ["CONTROLS"]),
          el("span", {}, ["ENGINEERING"]),
          el("span", {}, ["SERVICES"]),
        ]),
      ]);
    }

    function renderLetterhead() {
      return el("div", { class: "po-letterhead" }, [
        el("div", { class: "po-letterhead-brand" }, [
          brandLogo("po-letterhead-logo"),
        ]),
        el("div", { class: "po-letterhead-contact" }, [
          el("div", {}, [LETTERHEAD.address]),
          el("div", {}, [LETTERHEAD.phone]),
          el("div", {}, [LETTERHEAD.email]),
        ]),
      ]);
    }

    function renderProjectDetails() {
      return el("div", { class: "po-letterhead-details" }, projectDetails);
    }

    const mainPage = [
      renderLetterhead(),
      el("div", { class: "po-letterhead-rule" }),
      renderProjectDetails(),
      el("table", { class: "po-print-table" }, [
        el("thead", {}, [
          el("tr", {}, [
            el("th", {}, ["ITEM #"]),
            el("th", {}, ["DESCRIPTION"]),
            el("th", { class: "po-col-center" }, ["QTY"]),
            el("th", { class: "po-col-center" }, ["UNIT"]),
            el("th", { class: "po-col-center" }, ["UNIT COST"]),
            el("th", { class: "po-col-center" }, ["TOTAL COST"]),
          ]),
        ]),
        el("tbody", {}, rows.length ? rows : [el("tr", {}, [el("td", { colspan: "6" }, ["No line items."])])]),
        el("tfoot", {}, [
          el("tr", {}, [
            el("td", { colspan: "5", class: "po-total-label" }, ["GRAND TOTAL"]),
            el("td", { class: "po-cost mono" }, ["\u20B1" + formatMoney(grandTotal)]),
          ]),
        ]),
      ]),
      el("table", { class: "po-terms-table" }, [
        el("tbody", {}, [
          ["Delivery", printFooter.deliveryAddress],
          ["Lead Time", printFooter.leadTime],
          ["Warranty", printFooter.warranty],
          ["Payment Terms", printFooter.paymentTerms],
        ].map(([label, detail]) => el("tr", {}, [
          el("td", {}, [label]),
          el("td", {}, [detail]),
        ]))),
      ]),
      el("div", { class: "po-notes" }, [
        el("div", { class: "po-notes-title" }, ["NOTES:"]),
        el("div", {}, ["THIS OFFER IS GOOD UNTIL " + validityDate.toUpperCase() + "."]),
        el("div", {}, [printFooter.deliveryAddress.toUpperCase()]),
      ]),
      el("h2", { class: "po-footer-section-title" }, ["PAYMENT DETAILS"]),
      el("div", { class: "po-payment-details" }, [
        el("div", {}, [el("strong", {}, ["Payment Method: "]), printFooter.paymentMethod]),
        el("div", { class: "po-bank-name" }, [printFooter.bank]),
        el("div", {}, [el("strong", {}, ["Account Name: "]), printFooter.accountName]),
        el("div", {}, [el("strong", {}, ["Account Number: "]), printFooter.accountNumber]),
        printFooter.gcash
          ? el("div", { class: "po-payment-alt" }, [el("strong", {}, ["GCASH: "]), printFooter.gcash])
          : null,
      ]),
    ];

    const authorizationPage = [
      el("div", { class: "po-authorization-page" }, [
        el("div", { class: "po-signature-block" }, [
          el("div", { class: "po-signature-label" }, ["PREPARED BY:"]),
        printFooter.signatureImage
          ? el("div", { class: "po-signature-image" }, [
              el("img", { src: printFooter.signatureImage, alt: "Signature" }),
            ])
          : null,
        el("div", { class: "po-signature-line-wrap" }, [
          el("div", { class: "po-signature-line" }, []),
          el("div", { class: "po-signature-name" }, [printFooter.preparedBy]),
        ]),
        el("div", { class: "po-signature-position" }, [printFooter.preparedTitle]),
        el("div", { class: "po-signature-position" }, [printFooter.preparedCompany]),
        el("div", { class: "po-signature-label" }, ["RECEIVED BY:"]),
        el("div", { class: "po-signature-line-wrap" }, [
          el("div", { class: "po-signature-line" }, []),
          el("div", { class: "po-signature-name" }, [printFooter.approvedBy || "Name / Signature"]),
        ]),
        el("div", { class: "po-signature-position" }, [printFooter.approvedTitle || "Position"]),
        ]),
      ]),
    ];

    return el("div", {
      class: livePreview ? "po-print-sheet po-live-preview" : "print-only po-print-sheet",
    }, mainPage.concat(authorizationPage));
  }

  function printPO() {
    const originalTitle = document.title;
    document.title = "";
    window.addEventListener("afterprint", () => {
      document.title = originalTitle;
    }, { once: true });
    window.print();
  }

  function render() {
    root.innerHTML = "";
    const wrap = el("div", { class: "wrap no-print" }, []);

    wrap.appendChild(
      el("div", { class: "header" }, [
        el("div", {}, [
          el("div", { class: "eyebrow" }, ["Estimator"]),
          el("h1", {}, ["PO Creation Tool"]),
        ]),
      ])
    );

    if (editingId !== null) {
      wrap.appendChild(
        el("div", { class: "view-only-banner" }, [
          "Editing line #" +
            (quotations.findIndex((q) => q.id === editingId) + 1) +
            " \u2014 make your changes in the Builder tab, then use \u201cSave to PO\u201d there to update this line.",
        ])
      );
    }

    const grandTotal = quotations.reduce((sum, q) => sum + q.qty * roundUp(q.unitCost), 0);

    const incompleteCount = quotations.filter((q) => Array.isArray(q.warnings) && q.warnings.length).length;
    if (incompleteCount) {
      wrap.appendChild(
        el("div", { class: "po-incomplete-banner" }, [
          "\u26A0 " + incompleteCount + " line item" + (incompleteCount !== 1 ? "s are" : " is") +
            " marked incomplete \u2014 the prices below leave out the items listed on those lines.",
        ])
      );
    }

    const table = el("table", { class: "admin-table po-table" }, [
      el("thead", {}, [
        el("tr", {}, [
          el("th", {}, ["ITEM #"]),
          el("th", {}, ["DESCRIPTION"]),
          el("th", {}, ["QTY"]),
          el("th", {}, ["UNIT"]),
          el("th", {}, ["UNIT COST"]),
          el("th", {}, ["TOTAL COST"]),
          el("th", { class: "narrow" }, [""]),
        ]),
      ]),
      el(
        "tbody",
        {},
        quotations.length
          ? quotations.map((q, i) => renderRow(q, i))
          : [
              el("tr", {}, [
                el("td", { colspan: "7", class: "empty-state" }, [
                  "No saved line items yet. Configure a panel in the Builder tab, then use \u201cSave to PO\u201d there.",
                ]),
              ]),
            ]
      ),
    ]);
    wrap.appendChild(el("div", { class: "card admin-card" }, [table]));

    if (quotations.length) {
      wrap.appendChild(
        el("div", { class: "po-grand-total" }, [
          el("span", {}, ["PO Grand Total"]),
          el("span", { class: "mono" }, ["\u20B1" + formatMoney(grandTotal)]),
        ])
      );
    }

    // Header/footer editors + print action
    const printSection = el("div", { class: "section" }, [
      el("h2", {}, ["Print / Export as PDF"]),
      el("p", { class: "sub" }, [
        "Edit the letterhead and project details below, then use your browser's print dialog and choose \u201cSave as PDF.\u201d",
      ]),
      el("div", { class: "po-form-paper" }, [
        el("div", { class: "po-form-section-title" }, ["PROJECT INFORMATION"]),
      el("div", { class: "po-letterhead-editor" }, [
        ...[
          ["subject", "Subject"],
          ["attention", "Attention"],
          ["company", "Company name on document"],
          ["project", "Project name"],
          ["reference", "Reference number"],
          ["date", "Date"],
        ].map(([key, label]) => el("label", { class: "po-print-field-label" }, [
          label,
          el("input", {
            class: "po-print-input",
            type: "text",
            value: printHeader[key],
            oninput: (e) => {
              printHeader[key] = e.target.value;
              savePrintHeader();
            },
          }),
        ])),
      ]),
      el("div", { class: "po-form-section-title" }, ["SIGNATORIES"]),
      el("div", { class: "po-letterhead-editor" }, [
        ...[
          ["preparedBy", "Prepared by"],
          ["approvedBy", "Approved by"],
        ].map(([key, label]) => el("label", { class: "po-print-field-label" }, [
          label,
          el("input", {
            class: "po-print-input",
            type: "text",
            value: printFooter[key],
            oninput: (e) => {
              printFooter[key] = e.target.value;
              savePrintFooter();
            },
          }),
        ])),
        el("div", { class: "po-print-field-label" }, [
          "Signature (shown above Prepared by)",
          el("input", {
            class: "po-print-input",
            type: "file",
            accept: "image/*",
            onchange: (e) => {
              const file = e.target.files && e.target.files[0];
              if (!file) return;
              readSignatureFile(file, (dataUrl) => {
                printFooter.signatureImage = dataUrl;
                savePrintFooter();
                render();
              });
            },
          }),
          printFooter.signatureImage
            ? el("div", { class: "po-signature-preview" }, [
                el("img", { src: printFooter.signatureImage, alt: "Signature preview" }),
                el("button", {
                  class: "toolbar-btn",
                  type: "button",
                  onclick: () => {
                    printFooter.signatureImage = "";
                    savePrintFooter();
                    render();
                  },
                }, ["Remove signature"]),
              ])
            : null,
        ]),
      ]),
      el("div", { class: "po-form-section-title" }, ["TERMS"]),
      el("div", { class: "po-letterhead-editor" }, [
        ...[
          ["leadTime", "Lead time"],
          ["deliveryAddress", "Delivery"],
        ].map(([key, label]) => el("label", { class: "po-print-field-label" }, [
          label,
          el("input", {
            class: "po-print-input",
            type: "text",
            value: printFooter[key],
            oninput: (e) => {
              printFooter[key] = e.target.value;
              savePrintFooter();
            },
          }),
        ])),
      ]),
      ]),
      el(
        "div",
        { class: "po-preview-actions" },
        [el(
          "button",
          { class: "add-btn", onclick: () => { render(); printPO(); } },
          ["Print / Save as PDF"]
        )]
      ),
    ]);
    wrap.appendChild(printSection);

    root.appendChild(wrap);
    root.appendChild(renderPrintSheet(grandTotal, false));
  }

  // ---- Bridge for the Builder tab's "Save to PO" control ----
  window.savePOItem = async function (name) {
    const config = window.getBuilderConfig ? window.getBuilderConfig() : null;
    if (!config) return null;
    const description = buildDescriptionLines(config, name).join("\n");
    const existing = editingId !== null ? quotations.find((q) => q.id === editingId) : null;
    const record = {
      name: name || "PANEL BOARD",
      description,
      qty: existing && existing.qty ? existing.qty : 1,
      unit: "ASSY",
      unitCost: roundUp(config.grandTotal),
      config,
      warnings: Array.isArray(config.warnings) ? config.warnings : [], // what was missing from this estimate
      savedAt: Date.now(),
    };
    let id;
    if (editingId !== null) {
      await DBops.updateQuotation(editingId, record);
      id = editingId;
      editingId = null;
    } else {
      id = await DBops.addQuotation(record);
    }
    await refreshQuotations();
    render();
    return id;
  };

  window.getPOEditingId = function () {
    return editingId;
  };

  window.cancelPOEdit = function () {
    editingId = null;
    render();
  };

  window.DBReady.then(async () => {
    await refreshQuotations();
    render();
  }).catch((err) => window.reportDBError(err));
  window.renderPO = render;
})();
