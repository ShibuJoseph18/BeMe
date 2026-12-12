import { registerWebModule, NativeModule } from 'expo';

// BemeGraphModule is not available on the web platform.
class BemeGraphModule extends NativeModule<{}> {}

export default registerWebModule(BemeGraphModule, 'BemeGraphModule');
