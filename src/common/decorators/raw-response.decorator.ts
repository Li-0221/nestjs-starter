import { SetMetadata } from '@nestjs/common';

export const RAW_RESPONSE_KEY = 'raw_response';

/** Skips global response envelope wrapping on a controller or route handler. */
export const RawResponse = () => SetMetadata(RAW_RESPONSE_KEY, true);
