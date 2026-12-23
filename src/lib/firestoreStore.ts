import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  OutletConfig,
  TrackingEvent,
  TrackingResult,
  UserPreferences,
} from '../types/tracking';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function trunc(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned;
}

function sanitizeEvents(events: TrackingEvent[]) {
  return events.slice(0, 30).map((ev) => ({
    code: typeof ev.code === 'number' && Number.isFinite(ev.code) ? ev.code : null,
    status: trunc(ev.status, 160),
    scanTime: trunc(ev.scanTime, 64),
    scanNetworkName: trunc(ev.scanNetworkName, 128),
    description: trunc(ev.description, 1000),
    remark: trunc(ev.remark, 300),
  }));
}

function sanitizeSubWaybills(list: string[]) {
  return list
    .map((s) => trunc(s, 64))
    .filter((s) => s.length > 0)
    .slice(0, 50);
}

function buildShipmentPayload(
  uid: string,
  item: TrackingResult,
  existingNote?: string,
  derived?: { pickupOutlet?: string; pickupDate?: string; outletPhone?: string }
) {
  const waybillNo = trunc(item.waybillNo, 64);
  return {
    ownerId: uid,
    waybillNo,
    keyword: trunc(item.keyword || waybillNo, 64),
    searchType: item.searchType === '2' ? '2' : '1',
    state: item.state,
    stateLabel: trunc(item.stateLabel || 'Menunggu', 64),
    latestStatus: trunc(item.latestStatus, 160),
    latestTime: trunc(item.latestTime, 64),
    latestDescription: trunc(item.latestDescription, 1000),
    latestNetwork: trunc(item.latestNetwork, 128),
    originCity: trunc(item.originCity, 128),
    destinationCity: trunc(item.destinationCity, 128),
    pickupOutlet: trunc(derived?.pickupOutlet ?? item.pickupOutlet ?? '', 64),
    pickupDate: trunc(derived?.pickupDate ?? item.pickupDate ?? '', 32),
    outletPhone: trunc(derived?.outletPhone ?? item.outletPhone ?? '', 32),
    note: trunc(item.note ?? existingNote ?? '', 500),
    returnPickedUp: Boolean(item.returnPickedUp),
    returnPickedUpAt: trunc(item.returnPickedUpAt ?? '', 64),
    requiresVerification: Boolean(item.requiresVerification),
    verified: Boolean(item.verified),
    errorMessage: trunc(item.errorMessage, 500),
    checkedAt: trunc(item.checkedAt || new Date().toISOString(), 64),
    info: item.info
      ? {
          expressTypeName: trunc(item.info.expressTypeName, 120),
          senderCityName: trunc(item.info.senderCityName, 120),
          senderProvinceName: trunc(item.info.senderProvinceName, 120),
          receiverCityName: trunc(item.info.receiverCityName, 120),
          receiverProvinceName: trunc(item.info.receiverProvinceName, 120),
          senderName: trunc(item.info.senderName, 120),
          receiverName: trunc(item.info.receiverName, 120),
          packageNumber: item.info.packageNumber ?? null,
          packageTotalWeight: item.info.packageTotalWeight ?? null,
          packageChargeWeight: item.info.packageChargeWeight ?? null,
          packageTotalVolume: item.info.packageTotalVolume ?? null,
          goodsName: trunc(item.info.goodsName, 160),
          collectTime: trunc(item.info.collectTime, 64),
          dispatchTime: trunc(item.info.dispatchTime, 64),
          pickNetworkName: trunc(item.info.pickNetworkName, 128),
          dispatchNetworkName: trunc(item.info.dispatchNetworkName, 128),
          dispatchStaffName: trunc(item.info.dispatchStaffName, 128),
          collectStaffName: trunc(item.info.collectStaffName, 128),
          paidModeName: trunc(item.info.paidModeName, 100),
          claimFlag: Boolean(item.info.claimFlag),
          damageFlag: Boolean(item.info.damageFlag),
          lostFlag: Boolean(item.info.lostFlag),
          isVoid: Boolean(item.info.isVoid),
        }
      : null,
    events: sanitizeEvents(Array.isArray(item.events) ? item.events : []),
    subWaybills: sanitizeSubWaybills(Array.isArray(item.subWaybills) ? item.subWaybills : []),
  };
}

export async function loadUserShipments(uid: string): Promise<TrackingResult[]> {
  if (!uid || !SAFE_ID_REGEX.test(uid)) return [];
  const path = `users/${uid}/shipments`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        waybillNo: String(d.waybillNo || docSnap.id),
        keyword: String(d.keyword || docSnap.id),
        searchType: d.searchType === '2' ? '2' : '1',
        state: d.state || 'not_found',
        stateLabel: String(d.stateLabel || 'Tidak Ditemukan'),
        latestStatus: String(d.latestStatus || ''),
        latestTime: String(d.latestTime || ''),
        latestDescription: String(d.latestDescription || ''),
        latestNetwork: String(d.latestNetwork || ''),
        originCity: String(d.originCity || ''),
        destinationCity: String(d.destinationCity || ''),
        pickupOutlet: String(d.pickupOutlet || ''),
        pickupDate: String(d.pickupDate || ''),
        outletPhone: String(d.outletPhone || ''),
        note: String(d.note || ''),
        returnPickedUp: Boolean(d.returnPickedUp),
        returnPickedUpAt: String(d.returnPickedUpAt || ''),
        requiresVerification: Boolean(d.requiresVerification),
        verified: Boolean(d.verified),
        errorMessage: String(d.errorMessage || ''),
        checkedAt: String(d.checkedAt || new Date().toISOString()),
        info: d.info || null,
        events: Array.isArray(d.events) ? d.events : [],
        subWaybills: Array.isArray(d.subWaybills) ? d.subWaybills : [],
      } as TrackingResult;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertShipmentsBatch(
  uid: string,
  items: TrackingResult[],
  existingIds: Set<string>,
  deriveMeta: (item: TrackingResult) => {
    pickupOutlet: string;
    pickupDate: string;
    outletPhone: string;
  }
) {
  if (!uid || !SAFE_ID_REGEX.test(uid) || items.length === 0) return;
  const validItems = items.filter(
    (item) =>
      /^[A-Za-z0-9][A-Za-z0-9\-_]{3,63}$/.test(item.waybillNo) &&
      item.state !== 'pending' &&
      item.state !== 'loading'
  );
  if (validItems.length === 0) return;

  const basePath = `users/${uid}/shipments`;
  try {
    const chunkSize = 40;
    for (let i = 0; i < validItems.length; i += chunkSize) {
      const chunk = validItems.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const docRef = doc(db, basePath, item.waybillNo);
        const derived = deriveMeta(item);
        const payload = buildShipmentPayload(uid, item, item.note, derived);
        if (existingIds.has(item.waybillNo)) {
          const { ownerId: _owner, waybillNo: _wb, ...updatable } = payload;
          batch.update(docRef, {
            ...updatable,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(docRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          existingIds.add(item.waybillNo);
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function updateShipmentNote(uid: string, waybillNo: string, note: string) {
  if (!uid || !SAFE_ID_REGEX.test(uid)) return;
  const id = sanitizeDocId(waybillNo);
  if (!id || id.length < 4) return;
  const docPath = `users/${uid}/shipments/${id}`;
  try {
    await updateDoc(doc(db, `users/${uid}/shipments`, id), {
      note: trunc(note, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function updateShipmentReturnStatus(
  uid: string,
  waybillNo: string,
  returnPickedUp: boolean,
  returnPickedUpAt: string
) {
  if (!uid || !SAFE_ID_REGEX.test(uid)) return;
  const id = sanitizeDocId(waybillNo);
  if (!id || id.length < 4) return;
  const docPath = `users/${uid}/shipments/${id}`;
  try {
    await updateDoc(doc(db, `users/${uid}/shipments`, id), {
      returnPickedUp: Boolean(returnPickedUp),
      returnPickedUpAt: trunc(returnPickedUpAt, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteUserShipment(uid: string, waybillNo: string) {
  if (!uid || !SAFE_ID_REGEX.test(uid)) return;
  const id = sanitizeDocId(waybillNo);
  if (!id) return;
  const docPath = `users/${uid}/shipments/${id}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/shipments`, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function deleteAllUserShipments(uid: string): Promise<number> {
  if (!uid || !SAFE_ID_REGEX.test(uid)) return 0;
  const path = `users/${uid}/shipments`;
  let totalDeleted = 0;
  try {
    while (true) {
      const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
      const snap = await getDocs(q);
      if (snap.empty) break;

      const chunkSize = 40;
      for (let i = 0; i < snap.docs.length; i += chunkSize) {
        const chunk = snap.docs.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        for (const docSnap of chunk) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
        totalDeleted += chunk.length;
      }

      if (snap.docs.length < 200) break;
    }
    return totalDeleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserOutlets(uid: string): Promise<Record<string, OutletConfig>> {
  if (!uid || !SAFE_ID_REGEX.test(uid)) return {};
  const path = `users/${uid}/outlets`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    const map: Record<string, OutletConfig> = {};
    for (const docSnap of snap.docs) {
      const d = docSnap.data();
      const code = String(d.code || docSnap.id).toUpperCase();
      map[code] = {
        code,
        alias: String(d.alias || ''),
        phone: String(d.phone || ''),
        notes: String(d.notes || ''),
      };
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserOutlet(uid: string, config: OutletConfig) {
  if (!uid || !SAFE_ID_REGEX.test(uid)) return;
  const code = sanitizeDocId(config.code).toUpperCase();
  if (!code || code.length < 2) return;
  const docPath = `users/${uid}/outlets/${code}`;
  try {
    const ref = doc(db, `users/${uid}/outlets`, code);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        alias: trunc(config.alias, 100),
        phone: trunc(config.phone, 32),
        notes: trunc(config.notes, 300),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        code,
        alias: trunc(config.alias, 100),
        phone: trunc(config.phone, 32),
        notes: trunc(config.notes, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function loadUserPreferences(uid: string): Promise<UserPreferences | null> {
  if (!uid || !SAFE_ID_REGEX.test(uid)) return null;
  const docPath = `users/${uid}/settings/preferences`;
  try {
    const snap = await getDoc(doc(db, `users/${uid}/settings`, 'preferences'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      defaultValidateCode: String(d.defaultValidateCode || '5452'),
      validateCodes:
        typeof d.validateCodes === 'string' && /^(\d{4}(,\d{4}){0,9})?$/.test(d.validateCodes)
          ? d.validateCodes
          : '',
      autoValidate: Boolean(d.autoValidate),
      stuckDaysThreshold:
        typeof d.stuckDaysThreshold === 'number' &&
        d.stuckDaysThreshold >= 1 &&
        d.stuckDaysThreshold <= 30
          ? Math.round(d.stuckDaysThreshold)
          : 3,
      lang: d.lang === 'EN' || d.lang === 'CN' ? d.lang : 'ID',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function saveUserPreferences(uid: string, prefs: UserPreferences) {
  if (!uid || !SAFE_ID_REGEX.test(uid)) return;
  const docPath = `users/${uid}/settings/preferences`;
  const cleanCode = /^\d{4}$/.test(prefs.defaultValidateCode) ? prefs.defaultValidateCode : '';
  const cleanCodesCsv = (prefs.validateCodes || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d{4}$/.test(s))
    .slice(0, 10)
    .join(',');
  const threshold = Math.min(30, Math.max(1, Math.round(prefs.stuckDaysThreshold || 3)));
  try {
    const ref = doc(db, `users/${uid}/settings`, 'preferences');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        defaultValidateCode: cleanCode,
        validateCodes: cleanCodesCsv,
        autoValidate: Boolean(prefs.autoValidate),
        stuckDaysThreshold: threshold,
        lang: prefs.lang,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        defaultValidateCode: cleanCode,
        validateCodes: cleanCodesCsv,
        autoValidate: Boolean(prefs.autoValidate),
        stuckDaysThreshold: threshold,
        lang: prefs.lang,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}
