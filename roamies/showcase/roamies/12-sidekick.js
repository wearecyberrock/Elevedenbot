// The chosen sidekick: pure Roamies LED matrix dither blob in Assimilis colours + pixel face glint.
Roamie.register(Roamie.ditherKit({
  id: 'sidekick', label: 'Assimilis Companion', matrix: true, pixel: 1.3, glow: 0.55, speed: 80,
  faceStyle: 'assimilis',
  pal: [[12, 6, 22], [72, 32, 128], [144, 81, 225], [230, 20, 120], [255, 228, 246]],
  plugin: (kit) => Roamie.agentPlugin?.(kit) ?? null,
}));
