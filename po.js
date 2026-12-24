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

  // Built-in signature (background removed). Replace or remove it from the PO page.
  const DEFAULT_SIGNATURE = "data:image/png;base64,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";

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
    signatureRemoved: false,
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

  // Printed signature size as a fraction of its original size (1 = full size).
  // Applied inline so it works even if an older styles.css is still cached.
  const SIGNATURE_SCALE = 0.2;

  function currentSignature() {
    if (printFooter.signatureRemoved) return "";
    return printFooter.signatureImage || DEFAULT_SIGNATURE;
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
        // "6MM*25MM*6000MM - 2 PCS" -> "6MM*25MM - 2 PCS"; no length or breaker rating is shown.
        const barSize = bar && bar.needed ? busbarSizeLabel(bar.needed) : "BUSBAR";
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

  // Busbar sizes are stored as thickness*width*length in mm ("6MM*25MM*6000MM",
  // with " - 2 PCS" for doubles). The PO shows thickness*width (and the piece count).
  // Older saved rows ("6MM X 25MM X 20FT (...)") are still understood.
  function busbarSizeLabel(needed) {
    const text = String(needed).trim();
    const m = text.match(/^(\d+(?:\.\d+)?MM)\s*\*\s*(\d+(?:\.\d+)?MM)\s*\*\s*\d+(?:\.\d+)?MM(\s*-\s*\d+\s*PCS)?$/i);
    if (m) return m[1] + "*" + m[2] + (m[3] ? " - " + m[3].replace(/[-\s]+/g, " ").trim() : "");
    const legacy = text.match(/^(.*?)\s*X\s*20FT/i);
    return legacy ? legacy[1] : text;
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
        currentSignature()
          ? el("div", {
              class: "po-signature-image",
              style: "position:relative;z-index:2;display:flex;align-items:flex-end;justify-content:center;" +
                "width:240px;height:" + (40 * SIGNATURE_SCALE) + "px;margin:4px 0 " + (-10 * SIGNATURE_SCALE) + "px;",
            }, [
              el("img", {
                src: currentSignature(),
                alt: "Signature",
                decoding: "sync",
                style: "display:block;max-width:none;max-height:none;height:auto;width:" + (240 * SIGNATURE_SCALE) + "px;",
              }),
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
          el("div", { class: "po-signature-name" }, [printFooter.approvedBy || ""]),
        ]),
        el("div", { class: "po-signature-position" }, [printFooter.approvedTitle || "Client"]),
        ]),
      ]),
    ];

    return el("div", {
      class: livePreview ? "po-print-sheet po-live-preview" : "print-only po-print-sheet",
    }, mainPage.concat(authorizationPage));
  }

  // Waits until every image on the print sheet (e.g. the signature) has loaded and
  // decoded, so the browser's print preview doesn't snapshot the page without it.
  function imagesReady() {
    const imgs = Array.from(root.querySelectorAll(".print-only img"));
    return Promise.all(imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise((resolve) => {
        img.addEventListener("load", resolve, { once: true });
        img.addEventListener("error", resolve, { once: true });
      });
    })).then(() => Promise.all(imgs.map((img) => (img.decode ? img.decode().catch(() => {}) : null))));
  }

  async function printPO() {
    const originalTitle = document.title;
    document.title = "";
    window.addEventListener("afterprint", () => {
      document.title = originalTitle;
    }, { once: true });
    await imagesReady();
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
                printFooter.signatureRemoved = false;
                savePrintFooter();
                render();
              });
            },
          }),
          currentSignature()
            ? el("div", { class: "po-signature-preview" }, [
                el("img", { src: currentSignature(), alt: "Signature preview" }),
                el("button", {
                  class: "toolbar-btn",
                  type: "button",
                  onclick: () => {
                    printFooter.signatureImage = "";
                    printFooter.signatureRemoved = true;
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
