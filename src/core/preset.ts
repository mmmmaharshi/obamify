export interface UnprocessedPreset {
  name: string;
  width: number;
  height: number;
  source_img: Uint8Array; // RGB
}

export interface Preset {
  inner: UnprocessedPreset;
  assignments: number[];
}
