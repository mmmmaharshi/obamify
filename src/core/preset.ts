export interface UnprocessedPreset {
  name: string;
  width: number;
  height: number;
  source_img: Uint8Array; // RGB
}

export interface Preset {
  inner: UnprocessedPreset;
  assignments: number[];
  // Photo-perfect target shown once the morph animation settles.
  target_photo?: { width: number; height: number; source_img: Uint8Array };
}
