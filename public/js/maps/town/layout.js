(function (root) {
  const layout = { name: 'town', seed: 11, counts: [110, 120, 45], fields: [[-30,28],[32,-30],[30,32],[-34,-36]], houses: [[-60,-60,1,1],[0,-62,3,0],[60,-58,5,1],[-62,-5,1,1],[-20,-8,3,0],[24,4,5,1],[64,6,1,0],[-56,56,3,1],[2,58,5,1],[58,60,3,0]] };
  if (typeof module !== 'undefined') module.exports = layout; else (root.layouts ||= {}).town = layout;
})(this);
