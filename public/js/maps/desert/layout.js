(function (root) {
  const layout = { name: 'desert', seed: 23, counts: [50, 0, 90], fields: [], houses: [[-70,-55,1,0],[5,-70,2,0],[65,-25,1,0],[-60,5,2,0],[8,-2,3,0],[60,55,1,0],[-30,65,1,0]] };
  if (typeof module !== 'undefined') module.exports = layout; else (root.layouts ||= {}).desert = layout;
})(this);
