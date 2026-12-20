import os from 'os';
import path from 'path';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = '';
process.env.UPLOAD_DIR = path.join(os.tmpdir(), 'rentease-test-uploads');
process.env.STORAGE_DRIVER = 'local';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret-123';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-test-refresh-secret-123';
