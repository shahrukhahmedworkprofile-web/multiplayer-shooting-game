(function (root) {
  const layout = { name: 'snow', seed: 37, counts: [90, 0, 50], fields: [], houses: [[-65,-65,2,0],[0,-50,1,0],[65,-60,2,0],[-35,0,1,0],[40,5,2,0],[-65,60,2,0],[5,65,1,0],[70,65,2,0]] };
  if (typeof module !== 'undefined') module.exports = layout; else (root.layouts ||= {}).snow = layout;
})(this);
