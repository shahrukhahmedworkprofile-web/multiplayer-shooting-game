(function (root) {
  const layout = { name: 'forest', seed: 51, counts: [260, 220, 30], fields: [], houses: [[-55,-35,1,0],[35,-70,2,0],[0,45,1,0],[70,15,2,0]] };
  if (typeof module !== 'undefined') module.exports = layout; else (root.layouts ||= {}).forest = layout;
})(this);
