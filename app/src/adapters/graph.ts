import { requireOptionalNativeModule } from "expo";
import { GraphRecordStore, type NativeGraph } from "../domain/graph-store";
const native = requireOptionalNativeModule<NativeGraph>("BemeGraph");
const unavailable = async (): Promise<never> => {
  throw new Error(
    "Install the BeMe development build. Expo Go does not include its private graph.",
  );
};
export class RelateStore extends GraphRecordStore {
  constructor() {
    super(
      native ?? { open: unavailable, execute: unavailable, clear: unavailable },
    );
  }
}
