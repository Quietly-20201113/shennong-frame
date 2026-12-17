export interface MapPoint { longitude: number; latitude: number }
export interface MapAddressPoint extends MapPoint { province: string; city: string; district: string }
export interface MapLocationConfiguration {
  sdkUrl: string;
  serviceHost?: string;
  securityJsCode?: string;
  center?: MapPoint;
  city?: string;
  showMap?: boolean;
}
export interface MapLocationOptions { signal?: AbortSignal; onPoint?: (point: MapPoint) => void }
export interface MapLocationSession {
  searchAddress: (address: string | string[], signal?: AbortSignal) => Promise<Array<MapAddressPoint | null>>;
  reverseAddress: (point: MapPoint, signal?: AbortSignal) => Promise<string>;
  moveTo: (point: MapPoint) => Promise<void>;
  destroy: () => void;
}
