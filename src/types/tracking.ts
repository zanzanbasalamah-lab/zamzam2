export type SearchType = '1' | '2';

export type TrackingLang = 'ID' | 'EN' | 'CN';

export type TrackingState =
  | 'pending'
  | 'loading'
  | 'delivered'
  | 'in_transit'
  | 'returned'
  | 'void'
  | 'verification_required'
  | 'not_found'
  | 'error';

export interface TrackingEvent {
  code: number | null;
  status: string;
  scanTime: string;
  scanNetworkName: string;
  description: string;
  remark: string;
}

export interface TrackingShipmentInfo {
  expressTypeName: string;
  senderCityName: string;
  senderProvinceName: string;
  receiverCityName: string;
  receiverProvinceName: string;
  senderName: string;
  receiverName: string;
  packageNumber: number | null;
  packageTotalWeight: number | null;
  packageChargeWeight: number | null;
  packageTotalVolume: number | null;
  goodsName: string;
  collectTime: string;
  dispatchTime: string;
  pickNetworkName: string;
  dispatchNetworkName: string;
  dispatchStaffName: string;
  collectStaffName: string;
  paidModeName: string;
  claimFlag: boolean;
  damageFlag: boolean;
  lostFlag: boolean;
  isVoid: boolean;
}

export interface TrackingResult {
  waybillNo: string;
  keyword: string;
  searchType: SearchType;
  state: TrackingState;
  stateLabel: string;
  latestStatus: string;
  latestTime: string;
  latestDescription: string;
  latestNetwork: string;
  originCity: string;
  destinationCity: string;
  pickupOutlet?: string;
  pickupDate?: string;
  outletPhone?: string;
  note?: string;
  returnPickedUp?: boolean;
  returnPickedUpAt?: string;
  requiresVerification: boolean;
  verified: boolean;
  errorMessage: string;
  checkedAt: string;
  info: TrackingShipmentInfo | null;
  events: TrackingEvent[];
  subWaybills: string[];
}

export interface OutletConfig {
  code: string;
  alias: string;
  phone: string;
  notes: string;
}

export interface UserPreferences {
  defaultValidateCode: string;
  validateCodes?: string;
  autoValidate: boolean;
  stuckDaysThreshold: number;
  lang: TrackingLang;
}

export interface HistoryBatch {
  id: string;
  createdAt: string;
  searchType: SearchType;
  lang: TrackingLang;
  totalCount: number;
  deliveredCount: number;
  inTransitCount: number;
  verificationCount: number;
  notFoundCount: number;
  issueCount: number;
  waybillNos: string[];
  results: TrackingResult[];
}
