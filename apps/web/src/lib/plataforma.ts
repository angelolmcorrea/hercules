import { Capacitor } from "@capacitor/core";

export const ehNativo = (): boolean => Capacitor.isNativePlatform();
export const ehAndroid = (): boolean => Capacitor.getPlatform() === "android";
