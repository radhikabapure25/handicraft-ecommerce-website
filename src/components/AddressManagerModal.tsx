import React, { useEffect, useRef, useState } from 'react';
import {
  BriefcaseBusiness,
  Check,
  Home,
  LocateFixed,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { normalizeAuthIdentifier } from '../domain/paymentRails';
import type { AddressLabel, SavedAddress } from '../domain/types';
import { apiFetch } from '../lib/supabaseApi';

interface AddressManagerModalProps {
  open: boolean;
  addresses: SavedAddress[];
  selectedAddressId: string | null;
  syncError?: string | null;
  onClose: () => void;
  onSelectAddress: (address: SavedAddress) => Promise<void>;
  onSaveAddress: (address: SavedAddress) => Promise<void>;
  onDeleteAddress: (addressId: string) => Promise<void>;
  onSetDefaultAddress: (addressId: string) => Promise<void>;
}

type AddressFormState = Omit<SavedAddress, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
type AddressComponents = Array<{ long_name: string; types: string[] }>;

interface PlaceResult {
  address_components?: AddressComponents;
  geometry?: {
    location?: { lat: () => number; lng: () => number };
  };
}

interface PlacesAutocomplete {
  addListener(event: 'place_changed', handler: () => void): { remove: () => void };
  getPlace(): PlaceResult;
}

interface PlacesApi {
  Autocomplete: new (
    input: HTMLInputElement,
    options: Record<string, unknown>,
  ) => PlacesAutocomplete;
}

interface GeocoderResult {
  address_components?: AddressComponents;
}

interface GeocoderApi {
  geocode(
    request: { location: { lat: number; lng: number } },
    callback: (results: GeocoderResult[] | null, status: string) => void,
  ): void;
}

interface GeocodingLibrary {
  Geocoder: new () => GeocoderApi;
}

interface NominatimAddress {
  house_number?: string;
  building?: string;
  road?: string;
  suburb?: string;
  neighbourhood?: string;
  village?: string;
  town?: string;
  city?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
}

interface NominatimResult {
  address?: NominatimAddress;
}

interface AddressLocationPickerProps {
  address: AddressFormState;
  mapId: string;
  onAddressChange: (patch: Partial<AddressFormState>) => void;
}

interface LegacyMarkerEvent {
  latLng?: { lat: () => number; lng: () => number };
}

interface LegacyAddressMarker {
  addListener(
    eventName: string,
    handler: (event: LegacyMarkerEvent) => void,
  ): { remove: () => void };
  setMap(map: null): void;
}

interface LegacyMapsApi {
  Marker?: new (options: {
    position: { lat: number; lng: number };
    map: unknown;
    draggable: boolean;
    title: string;
  }) => LegacyAddressMarker;
}

function FallbackAddressMarker({
  position,
  onDragEnd,
}: {
  position: { lat: number; lng: number };
  onDragEnd: (position: { lat: number; lng: number }) => void;
}) {
  const map = useMap();
  const onDragEndRef = useRef(onDragEnd);
  onDragEndRef.current = onDragEnd;

  useEffect(() => {
    const maps = (window as Window & { google?: { maps?: LegacyMapsApi } }).google?.maps;
    if (!map || !maps?.Marker) return;
    const marker = new maps.Marker({
      position,
      map,
      draggable: true,
      title: 'Delivery location',
    });
    const listener = marker.addListener('dragend', (event) => {
      if (event.latLng) {
        onDragEndRef.current({ lat: event.latLng.lat(), lng: event.latLng.lng() });
      }
    });
    return () => {
      listener.remove();
      marker.setMap(null);
    };
  }, [map, position.lat, position.lng]);

  return null;
}

const EMPTY_ADDRESS: AddressFormState = {
  label: 'Home',
  customLabel: '',
  recipientName: '',
  phone: '',
  flatHouse: '',
  areaStreet: '',
  landmark: '',
  city: '',
  state: '',
  pincode: '',
  latitude: undefined,
  longitude: undefined,
  isDefault: false,
};

const FIELD_CLASS =
  'w-full rounded-lg border border-[#E5DEF0] dark:border-[#3A3054] bg-white dark:bg-[#241D35] px-3 py-2.5 text-sm text-[#211B2E] dark:text-[#F6F2FD] placeholder:text-[#8E859E] focus:border-[#5E43A6] focus:outline-none';

function componentValue(components: AddressComponents | undefined, type: string) {
  return components?.find((component) => component.types.includes(type))?.long_name ?? '';
}

function addressPatchFromComponents(
  components: AddressComponents | undefined,
): Partial<AddressFormState> {
  const sublocality =
    componentValue(components, 'sublocality_level_1') ||
    componentValue(components, 'sublocality') ||
    componentValue(components, 'neighborhood');
  const route = componentValue(components, 'route');
  const flatHouse = componentValue(components, 'street_number')
    || componentValue(components, 'premise');
  const areaStreet = [sublocality, route].filter(Boolean).join(', ');
  const city = componentValue(components, 'locality')
    || componentValue(components, 'administrative_area_level_2');
  const state = componentValue(components, 'administrative_area_level_1');
  const pincode = componentValue(components, 'postal_code').replace(/\D/g, '').slice(0, 6);
  return {
    ...(flatHouse ? { flatHouse } : {}),
    ...(areaStreet ? { areaStreet } : {}),
    ...(city ? { city } : {}),
    ...(state ? { state } : {}),
    ...(pincode ? { pincode } : {}),
  };
}

function AddressLocationPicker({
  address,
  mapId,
  onAddressChange,
}: AddressLocationPickerProps) {
  const placesLibrary = useMapsLibrary('places');
  const geocodingLibrary = useMapsLibrary('geocoding');
  const markerLibrary = useMapsLibrary('marker');
  const useAdvancedMarker = Boolean(
    mapId && markerLibrary && 'AdvancedMarkerElement' in markerLibrary,
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const [marker, setMarker] = useState<{ lat: number; lng: number }>(() => ({
    lat: address.latitude ?? 20.5937,
    lng: address.longitude ?? 78.9629,
  }));
  const addressRef = useRef(address);
  addressRef.current = address;
  const [locationMessage, setLocationMessage] = useState<string | null>(null);

  const reverseGeocode = async (location: { lat: number; lng: number }) => {
    const library = geocodingLibrary as unknown as GeocodingLibrary | null;
    let googleComponents: AddressComponents | undefined;
    if (library) {
      try {
        googleComponents = await new Promise<AddressComponents | undefined>((resolve) => {
          new library.Geocoder().geocode({ location }, (results, status) => {
            if (status === 'OK' && results?.[0]?.address_components) {
              resolve(results[0].address_components);
              return;
            }
            if (status === 'OVER_QUERY_LIMIT' || status === 'REQUEST_DENIED') {
              window.dispatchEvent(new Event('gmp-quota-exceeded'));
            }
            resolve(undefined);
          });
        });
      } catch {
        googleComponents = undefined;
      }
    }

    if (googleComponents) {
      const patch = addressPatchFromComponents(googleComponents);
      const { flatHouse, ...addressPatch } = patch;
      onAddressChange({
        ...addressPatch,
        ...(!addressRef.current.flatHouse.trim() && flatHouse ? { flatHouse } : {}),
        latitude: location.lat,
        longitude: location.lng,
      });
      const placeName = patch.areaStreet?.split(',')[0] || patch.city || 'your location';
      setLocationMessage(`Location captured: ${placeName}${patch.pincode ? ` · ${patch.pincode}` : ''}`);
      return;
    }

    try {
      const url = new URL('https://nominatim.openstreetmap.org/reverse');
      url.search = new URLSearchParams({
        format: 'jsonv2',
        lat: String(location.lat),
        lon: String(location.lng),
        addressdetails: '1',
      }).toString();
      const response = await fetch(url, { headers: { 'Accept-Language': 'en' } });
      if (!response.ok) throw new Error(`Reverse geocoding returned ${response.status}.`);
      const result = await response.json() as NominatimResult;
      const resultAddress = result.address;
      if (!resultAddress) throw new Error('No address details were returned.');

      const areaStreet = [
        resultAddress.road,
        resultAddress.suburb,
        resultAddress.neighbourhood,
        resultAddress.village,
        resultAddress.town,
      ].filter((part, index, parts): part is string => Boolean(part) && parts.indexOf(part) === index).join(', ');
      const city = resultAddress.city || resultAddress.town || resultAddress.state_district || '';
      const pincode = (resultAddress.postcode ?? '').replace(/\D/g, '').slice(0, 6);
      const flatHouse = resultAddress.house_number || resultAddress.building || '';
      const patch: Partial<AddressFormState> = {
        ...(areaStreet ? { areaStreet } : {}),
        ...(city ? { city } : {}),
        ...(resultAddress.state ? { state: resultAddress.state } : {}),
        ...(pincode ? { pincode } : {}),
        ...(flatHouse && !addressRef.current.flatHouse.trim() ? { flatHouse } : {}),
        latitude: location.lat,
        longitude: location.lng,
      };
      onAddressChange(patch);
      const placeName = areaStreet.split(',')[0] || city || 'your location';
      setLocationMessage(`Location captured: ${placeName}${pincode ? ` · ${pincode}` : ''}`);
    } catch {
      setLocationMessage('Location captured, but address lookup failed. Enter the address and PIN manually.');
    }
  };

  useEffect(() => {
    const input = searchRef.current;
    if (!input || !placesLibrary) return;
    const library = placesLibrary as unknown as PlacesApi;
    const autocomplete = new library.Autocomplete(input, {
      componentRestrictions: { country: 'in' },
      fields: ['address_components', 'geometry'],
      types: ['address'],
    });
    const listener = autocomplete.addListener('place_changed', () => {
      const place = autocomplete.getPlace();
      const point = place.geometry?.location;
      if (!point) {
        setLocationMessage('Choose a suggested Indian address to place the map pin.');
        return;
      }
      const next = { lat: point.lat(), lng: point.lng() };
      setMarker(next);
      const patch = addressPatchFromComponents(place.address_components);
      const { flatHouse, ...addressPatch } = patch;
      onAddressChange({
        ...addressPatch,
        ...(!addressRef.current.flatHouse.trim() && flatHouse ? { flatHouse } : {}),
        latitude: next.lat,
        longitude: next.lng,
      });
      setLocationMessage(null);
    });
    return () => listener.remove();
  }, [placesLibrary, onAddressChange]);

  useEffect(() => {
    if (address.latitude === undefined || address.longitude === undefined) return;
    setMarker({ lat: address.latitude, lng: address.longitude });
  }, [address.latitude, address.longitude]);

  const setCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationMessage('Location is unavailable on this device. Enter your PIN manually.');
      return;
    }
    setLocationMessage('Finding your current location…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const next = { lat: coords.latitude, lng: coords.longitude };
        setMarker(next);
        reverseGeocode(next);
      },
      () => setLocationMessage('Location permission is unavailable. Enter your address and PIN manually.'),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  };

  const moveMarker = (next: { lat: number; lng: number }) => {
    setMarker(next);
    reverseGeocode(next);
  };

  return (
    <div className="space-y-2.5">
      <label className="block text-xs font-semibold text-[#211B2E] dark:text-[#F5F1FC]" htmlFor="address-map-search">
        Search society, street, or landmark
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E859E]" />
          <input
            ref={searchRef}
            id="address-map-search"
            className={`${FIELD_CLASS} pl-9`}
            placeholder="Search an Indian address"
            autoComplete="off"
          />
        </div>
        <button
          type="button"
          onClick={setCurrentLocation}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E5DEF0] dark:border-[#3A3054] px-3 text-xs font-semibold text-[#5E43A6] dark:text-[#C4AEFA] hover:bg-[#F3EFFA] dark:hover:bg-[#32294A]"
        >
          <LocateFixed className="h-4 w-4" />
          Current
        </button>
      </div>
      <div className="h-44 overflow-hidden rounded-xl border border-[#E5DEF0] dark:border-[#3A3054]">
        <GoogleMap
          mapId={mapId || undefined}
          center={marker}
          defaultCenter={marker}
          defaultZoom={15}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          className="h-full w-full"
          onClick={(event) => {
            const point = event.detail.latLng;
            if (point) moveMarker({ lat: point.lat, lng: point.lng });
          }}
        >
          {useAdvancedMarker ? (
            <AdvancedMarker
              position={marker}
              title="Delivery location"
              draggable
              onDragEnd={(event) => {
                const point = event.latLng;
                if (point) moveMarker({ lat: point.lat(), lng: point.lng() });
              }}
            />
          ) : (
            <FallbackAddressMarker position={marker} onDragEnd={moveMarker} />
          )}
        </GoogleMap>
      </div>
      {locationMessage && (
        <p role="status" className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
          {locationMessage}
        </p>
      )}
    </div>
  );
}

function labelIcon(label: AddressLabel) {
  if (label === 'Work') return BriefcaseBusiness;
  if (label === 'Other') return MapPin;
  return Home;
}

export function AddressManagerModal({
  open,
  addresses,
  selectedAddressId,
  syncError,
  onClose,
  onSelectAddress,
  onSaveAddress,
  onDeleteAddress,
  onSetDefaultAddress,
}: AddressManagerModalProps) {
  const [mapsApiKey, setMapsApiKey] = useState(
    () => import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '',
  );
  const mapsMapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() ?? '';
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AddressFormState>(EMPTY_ADDRESS);
  const [saving, setSaving] = useState(false);
  const [busyAddressId, setBusyAddressId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pinStatus, setPinStatus] = useState<string | null>(null);
  const [pinLookupRevision, setPinLookupRevision] = useState(0);

  useEffect(() => {
    if (!open || mapsApiKey) return;
    let active = true;
    apiFetch('/api/maps/config')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (active && data?.apiKey) setMapsApiKey(String(data.apiKey));
      })
      .catch(() => {
        if (active) setMapsApiKey('');
      });
    return () => {
      active = false;
    };
  }, [open, mapsApiKey]);

  useEffect(() => {
    const pincode = form.pincode.trim();
    if (!/^[1-9][0-9]{5}$/.test(pincode)) {
      setPinStatus(null);
      return;
    }
    const timer = window.setTimeout(() => {
      apiFetch(`/api/logistics/serviceability?pincode=${pincode}&weightGrams=500`)
        .then(async (response) => {
          const result = await response.json();
          setPinStatus(
            response.ok && result.serviceable
              ? `Deliverable · ${result.city}, ${result.state}`
              : result.message || 'Courier serviceability could not be confirmed.',
          );
        })
        .catch(() => setPinStatus('Serviceability check unavailable. You can still save this PIN.'));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [form.pincode, pinLookupRevision]);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setForm(EMPTY_ADDRESS);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const beginNewAddress = () => {
    setEditingId(null);
    setForm({ ...EMPTY_ADDRESS, isDefault: addresses.length === 0 });
    setError(null);
  };

  const beginEdit = (address: SavedAddress) => {
    setEditingId(address.id);
    setForm({
      label: address.label,
      customLabel: address.customLabel,
      recipientName: address.recipientName,
      phone: address.phone,
      flatHouse: address.flatHouse,
      areaStreet: address.areaStreet,
      landmark: address.landmark,
      city: address.city,
      state: address.state,
      pincode: address.pincode,
      latitude: address.latitude,
      longitude: address.longitude,
      isDefault: address.isDefault,
    });
    setError(null);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const phone = normalizeAuthIdentifier(form.phone);
    if (!phone.valid || phone.type !== 'phone') {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!/^[1-9][0-9]{5}$/.test(form.pincode)) {
      setError('Enter a valid 6-digit Indian PIN code.');
      return;
    }
    if (
      !form.recipientName.trim() ||
      !form.flatHouse.trim() ||
      !form.areaStreet.trim() ||
      !form.city.trim() ||
      !form.state.trim()
    ) {
      setError('Complete the required address and recipient fields.');
      return;
    }

    const address: SavedAddress = {
      ...form,
      id: editingId ?? crypto.randomUUID(),
      phone: phone.normalized,
      recipientName: form.recipientName.trim(),
      flatHouse: form.flatHouse.trim(),
      areaStreet: form.areaStreet.trim(),
      landmark: form.landmark?.trim() || undefined,
      city: form.city.trim(),
      state: form.state.trim(),
      customLabel: form.label === 'Other' ? form.customLabel?.trim() || undefined : undefined,
    };
    setSaving(true);
    try {
      await onSaveAddress(address);
      setEditingId(null);
      setForm(EMPTY_ADDRESS);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this address.');
    } finally {
      setSaving(false);
    }
  };

  const runAddressAction = async (
    id: string,
    action: () => Promise<void>,
  ) => {
    setError(null);
    setBusyAddressId(id);
    try {
      await action();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not update this address.');
    } finally {
      setBusyAddressId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#100D18]/70 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Manage delivery addresses"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E5DEF0] dark:border-[#32294A] bg-white dark:bg-[#171224] text-[#211B2E] dark:text-[#F5F1FC] shadow-2xl">
        <header className="flex items-center justify-between border-b border-[#E5DEF0] dark:border-[#32294A] px-5 py-4">
          <div>
            <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6]">Delivery preferences</p>
            <h2 className="font-display text-xl font-semibold">Your addresses</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close address manager" className="rounded-lg p-2 hover:bg-[#F3EFFA] dark:hover:bg-[#32294A]">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-2">
          <section className="space-y-3 border-b border-[#E5DEF0] dark:border-[#32294A] p-4 sm:p-5 lg:border-b-0 lg:border-r">
            {syncError && (
              <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                {syncError}
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Saved addresses</h3>
              <button
                type="button"
                onClick={beginNewAddress}
                className="inline-flex items-center gap-1 rounded-lg bg-[#5E43A6] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4B338C]"
              >
                <Plus className="h-3.5 w-3.5" /> Add New
              </button>
            </div>
            {addresses.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#D4C7EB] dark:border-[#3A3054] p-5 text-sm text-[#5A5268] dark:text-[#BFB5D4]">
                No saved addresses yet. Add one to speed up checkout.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {addresses.map((address) => {
                  const Icon = labelIcon(address.label);
                  const label = address.label === 'Other' ? address.customLabel || 'Other' : address.label;
                  return (
                    <li key={address.id} className={`rounded-xl border p-3.5 ${selectedAddressId === address.id ? 'border-[#5E43A6] dark:border-[#B89FF6] bg-[#F3EFFA] dark:bg-[#241D35]' : 'border-[#E5DEF0] dark:border-[#32294A]'}`}>
                      <div className="flex items-start gap-3">
                        <span className="rounded-lg bg-[#F3EFFA] dark:bg-[#32294A] p-2 text-[#5E43A6] dark:text-[#C4AEFA]"><Icon className="h-4 w-4" /></span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold">{label}</span>
                            {address.isDefault && <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">Default</span>}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-[#5A5268] dark:text-[#C7BDD9]">
                            {address.flatHouse}, {address.areaStreet}{address.landmark ? `, near ${address.landmark}` : ''}, {address.city}, {address.state} {address.pincode}
                          </p>
                          <p className="mt-1 text-xs text-[#5A5268] dark:text-[#BFB5D4]">{address.recipientName} · {address.phone}</p>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busyAddressId === address.id}
                              onClick={() => void runAddressAction(address.id, () => onSelectAddress(address))}
                              className="rounded-lg bg-[#5E43A6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4B338C] disabled:opacity-50"
                            >
                              {selectedAddressId === address.id ? 'Delivering Here' : 'Deliver Here'}
                            </button>
                            {!address.isDefault && <button type="button" disabled={busyAddressId === address.id} onClick={() => void runAddressAction(address.id, () => onSetDefaultAddress(address.id))} className="px-2 py-1.5 text-xs font-medium text-[#5E43A6] dark:text-[#C4AEFA] disabled:opacity-50">Set Default</button>}
                            <button type="button" onClick={() => beginEdit(address)} aria-label={`Edit ${label} address`} className="rounded-md p-1.5 text-[#5A5268] hover:bg-[#F3EFFA] dark:hover:bg-[#32294A]"><Pencil className="h-3.5 w-3.5" /></button>
                            <button type="button" disabled={busyAddressId === address.id} onClick={() => void runAddressAction(address.id, () => onDeleteAddress(address.id))} aria-label={`Delete ${label} address`} className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <form onSubmit={handleSave} className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{editingId ? 'Edit address' : 'Address details'}</h3>
              {editingId && <button type="button" onClick={beginNewAddress} className="text-xs font-medium text-[#5E43A6] dark:text-[#C4AEFA]">Add another</button>}
            </div>
            <div className="flex gap-2" role="group" aria-label="Address label">
              {(['Home', 'Work', 'Other'] as AddressLabel[]).map((label) => (
                <button key={label} type="button" onClick={() => setForm((current) => ({ ...current, label }))} className={`rounded-full border px-3.5 py-1.5 text-xs font-medium ${form.label === label ? 'border-[#5E43A6] bg-[#5E43A6] text-white' : 'border-[#E5DEF0] dark:border-[#3A3054] text-[#5A5268] dark:text-[#C7BDD9]'}`}>{label}</button>
              ))}
            </div>
            {form.label === 'Other' && <input aria-label="Custom address label" className={FIELD_CLASS} placeholder="e.g. Parents' home" value={form.customLabel ?? ''} onChange={(event) => setForm((current) => ({ ...current, customLabel: event.target.value }))} />}

            {mapsApiKey ? (
              <APIProvider apiKey={mapsApiKey} language="en" region="IN" libraries={['places', 'geocoding', 'marker']} version="weekly">
                <AddressLocationPicker
                  address={form}
                  mapId={mapsMapId}
                  onAddressChange={(patch) => {
                    setForm((current) => ({ ...current, ...patch }));
                    if (patch.pincode) setPinLookupRevision((revision) => revision + 1);
                  }}
                />
              </APIProvider>
            ) : (
              <div className="rounded-lg border border-[#E5DEF0] dark:border-[#3A3054] bg-[#FBF9FD] dark:bg-[#221C32] p-3 text-xs text-[#5A5268] dark:text-[#C7BDD9]">
                Google Maps is unavailable. Enter your address and PIN below to continue.
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <input aria-label="Flat, house, or building" className={FIELD_CLASS} required placeholder="Flat / House / Building" value={form.flatHouse} onChange={(event) => setForm((current) => ({ ...current, flatHouse: event.target.value }))} />
              <input aria-label="Area, sector, or street" className={FIELD_CLASS} required placeholder="Area / Sector / Street" value={form.areaStreet} onChange={(event) => setForm((current) => ({ ...current, areaStreet: event.target.value }))} />
              <input aria-label="Landmark" className={FIELD_CLASS} placeholder="Landmark (optional)" value={form.landmark ?? ''} onChange={(event) => setForm((current) => ({ ...current, landmark: event.target.value }))} />
              <div>
                <input aria-label="6-digit Indian PIN code" className={FIELD_CLASS} required inputMode="numeric" maxLength={6} pattern="[1-9][0-9]{5}" placeholder="6-digit PIN" value={form.pincode} onChange={(event) => setForm((current) => ({ ...current, pincode: event.target.value.replace(/\D/g, '').slice(0, 6) }))} />
                {pinStatus && <p className="mt-1 text-[10px] text-[#5A5268] dark:text-[#BFB5D4]">{pinStatus}</p>}
              </div>
              <input aria-label="City" className={FIELD_CLASS} required placeholder="City" value={form.city} onChange={(event) => setForm((current) => ({ ...current, city: event.target.value }))} />
              <input aria-label="State" className={FIELD_CLASS} required placeholder="State" value={form.state} onChange={(event) => setForm((current) => ({ ...current, state: event.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input aria-label="Recipient name" className={FIELD_CLASS} required placeholder="Recipient name" value={form.recipientName} onChange={(event) => setForm((current) => ({ ...current, recipientName: event.target.value }))} />
              <input aria-label="10-digit mobile number" className={FIELD_CLASS} required inputMode="tel" placeholder="10-digit mobile" value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value.replace(/[^0-9+]/g, '').slice(0, 13) }))} />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#5A5268] dark:text-[#C7BDD9]">
              <input type="checkbox" checked={form.isDefault} onChange={(event) => setForm((current) => ({ ...current, isDefault: event.target.checked }))} className="accent-[#5E43A6]" />
              Set as default address
            </label>
            {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
            <button type="submit" disabled={saving} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5E43A6] py-2.5 text-sm font-semibold text-white hover:bg-[#4B338C] disabled:opacity-60">
              <Check className="h-4 w-4" /> {saving ? 'Saving…' : editingId ? 'Save Address' : 'Save Address'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
