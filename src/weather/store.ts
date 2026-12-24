import { invoke, isTauri } from "@tauri-apps/api/core";
import { rustState } from "../rustState.ts";
import { NONE, type Action, type Found, type Weather } from "./state.ts";

/** The weather, renewed whenever a forecast comes or a place changes. */
export const { use: useWeather, start: startWeather, act } = rustState<Weather, Action>("weather", NONE);

/** The places with this name. `null` when the service gave no answer. */
export async function searchPlaces(text: string): Promise<Found[] | null> {
  if (!isTauri()) return [];
  return invoke<Found[] | null>("search_places", { text });
}

/** Opens the page of the Windows settings where the location is turned on. */
export function openLocationSettings() {
  if (isTauri()) invoke("open_location_settings").catch(console.error);
}
