/* Promosyon kodları: yalnızca sunucuda durur, telefona gönderilmez.
   once: bir hesapta bir kez kullanılabilen kodlar (çip)
   repeat: her girişte çalışan kodlar (çip ve/veya Elmas) */
'use strict';
module.exports = {
  once: { batuhanakile: 100000 },
  repeat: {
    elika58: { chips: 100000, gems: 0 },
    batu42: { chips: 0, gems: 500 },
  },
};
