import { callFunction } from "./firebase";

export type ReturningCustomerAwardInput = {
  salonId: string;
  branchId: string;
  customerId: string;
  operationId: string;
} & ({ phoneLast3: string; phoneLast4?: never } | { phoneLast4: string; phoneLast3?: never });

export function awardReturningCustomerPoints(input: ReturningCustomerAwardInput) {
  // No direct Firestore fallback: only the authenticated server may change points.
  return callFunction<
    ReturningCustomerAwardInput,
    {
      requestId: string;
      alreadyProcessed: boolean;
      pointsAdded: number;
      pointsAfter: number;
    }
  >("awardReturningCustomerPoints", input);
}
