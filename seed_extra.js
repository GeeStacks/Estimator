const SEED_MECH_LUGS = [
  {"item_no":1,"ampere_trip":16,"mech_lugs_size":"10MMSQ","sets":1,"price":50,"cat_no":"MGL-A6"},
  {"item_no":2,"ampere_trip":20,"mech_lugs_size":"14MMSQ","sets":1,"price":50,"cat_no":"MGL-A6"},
  {"item_no":3,"ampere_trip":25,"mech_lugs_size":"14MMSQ","sets":1,"price":50,"cat_no":"MGL-A6"},
  {"item_no":4,"ampere_trip":30,"mech_lugs_size":"14MMSQ","sets":1,"price":50,"cat_no":"MGL-A6"},
  {"item_no":5,"ampere_trip":32,"mech_lugs_size":"14MMSQ","sets":1,"price":50,"cat_no":"MGL-A6"},
  {"item_no":6,"ampere_trip":40,"mech_lugs_size":"14MMSQ","sets":1,"price":50,"cat_no":"MGL-A6"},
  {"item_no":7,"ampere_trip":50,"mech_lugs_size":"14MMSQ","sets":1,"price":50,"cat_no":"MGL-A6"},
  {"item_no":8,"ampere_trip":60,"mech_lugs_size":"14MMSQ","sets":1,"price":50,"cat_no":"MGL-A6"},
  {"item_no":9,"ampere_trip":63,"mech_lugs_size":"35MMSQ","sets":1,"price":50,"cat_no":"MGL-A0"},
  {"item_no":10,"ampere_trip":75,"mech_lugs_size":"35MMSQ","sets":1,"price":50,"cat_no":"MGL-A0"},
  {"item_no":11,"ampere_trip":80,"mech_lugs_size":"50MMSQ","sets":1,"price":50,"cat_no":"MGL-A0"},
  {"item_no":12,"ampere_trip":100,"mech_lugs_size":"50MMSQ","sets":1,"price":50,"cat_no":"MGL-A0"},
  {"item_no":13,"ampere_trip":125,"mech_lugs_size":"125MMSQ","sets":1,"price":180,"cat_no":"MGLA-250"},
  {"item_no":14,"ampere_trip":160,"mech_lugs_size":"125MMSQ","sets":1,"price":180,"cat_no":"MGLA-250"},
  {"item_no":15,"ampere_trip":180,"mech_lugs_size":"125MMSQ","sets":1,"price":180,"cat_no":"MGLA-250"},
  {"item_no":16,"ampere_trip":200,"mech_lugs_size":"125MMSQ","sets":1,"price":180,"cat_no":"MGLA-250"},
  {"item_no":17,"ampere_trip":225,"mech_lugs_size":"125MMSQ","sets":1,"price":180,"cat_no":"MGLA-250"},
  {"item_no":18,"ampere_trip":250,"mech_lugs_size":"125MMSQ","sets":1,"price":180,"cat_no":"MGLA-250"},
  {"item_no":19,"ampere_trip":315,"mech_lugs_size":"200MMSQ","sets":1,"price":250,"cat_no":"MGLA-350"},
  {"item_no":20,"ampere_trip":320,"mech_lugs_size":"200MMSQ","sets":1,"price":250,"cat_no":"MGLA-350"},
  {"item_no":21,"ampere_trip":350,"mech_lugs_size":"250MMSQ","sets":1,"price":250,"cat_no":"MGLA-500"},
  {"item_no":22,"ampere_trip":400,"mech_lugs_size":"200MMSQ","sets":2,"price":250,"cat_no":"MGLA-350"},
  {"item_no":23,"ampere_trip":500,"mech_lugs_size":"200MMSQ","sets":2,"price":250,"cat_no":"MGLA-350"},
  {"item_no":24,"ampere_trip":600,"mech_lugs_size":"200MMSQ","sets":2,"price":250,"cat_no":"MGLA-350"},
  {"item_no":25,"ampere_trip":630,"mech_lugs_size":"200MMSQ","sets":2,"price":250,"cat_no":"MGLA-350"},
  {"item_no":26,"ampere_trip":700,"mech_lugs_size":"250MMSQ","sets":2,"price":400,"cat_no":"MGLA-500"},
  {"item_no":27,"ampere_trip":800,"mech_lugs_size":"250MMSQ","sets":3,"price":400,"cat_no":"MGLA-500"},
  {"item_no":28,"ampere_trip":1000,"mech_lugs_size":"300MMSQ","sets":3,"price":450,"cat_no":"MGLA-600"},
  {"item_no":29,"ampere_trip":1250,"mech_lugs_size":"350MMSQ","sets":3,"price":500,"cat_no":"MGLA-800"},
  {"item_no":30,"ampere_trip":1600,"mech_lugs_size":"400MMSQ","sets":4,"price":600,"cat_no":"MGLA-800"},
  {"item_no":31,"ampere_trip":2000,"mech_lugs_size":"500MMSQ","sets":4,"price":700,"cat_no":"MGLA-1000"}
];
// Live, editable mirror of mech lugs data (kept in sync with the admin DB by db.js).
const MECH_LUGS = [];

// Grounding busbar cost by branch count.
const SEED_GROUNDING_BUSBARS = [
  { branches: 10, cost: 700 },
  { branches: 12, cost: 700 },
  { branches: 14, cost: 700 },
  { branches: 16, cost: 1000 },
  { branches: 18, cost: 1000 },
  { branches: 20, cost: 1000 },
  { branches: 22, cost: 1000 },
  { branches: 24, cost: 1500 },
  { branches: 26, cost: 2000 },
  { branches: 28, cost: 2000 },
  { branches: 30, cost: 2000 },
  { branches: 32, cost: 2000 },
];
// Live, editable mirror of grounding busbars data (kept in sync with the admin DB by db.js).
const GROUNDING_BUSBARS = [];
