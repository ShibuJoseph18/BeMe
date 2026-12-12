import { NativeModule, requireNativeModule } from 'expo';

declare class BemeGraphModule extends NativeModule<{}> {
  setValueAsync(value: string): Promise<void>;
}

export default requireNativeModule<BemeGraphModule>('BemeGraph');
