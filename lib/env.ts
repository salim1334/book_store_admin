import { z } from 'zod';

const serverEnvSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    NEXTAUTH_URL: z.string().url(),
    NEXTAUTH_SECRET: z.string().min(1),
    MOBILE_API_KEY: z.string().min(1),
    AWS_REGION: z.string().min(1),
    AWS_S3_BUCKET: z.string().min(3),
    ASSET_BASE_URL: z.string().url(),
    AWS_ACCESS_KEY_ID: z.string().optional(),
    AWS_SECRET_ACCESS_KEY: z.string().optional(),
    AWS_SESSION_TOKEN: z.string().optional(),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().optional(),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_FROM: z.string().optional(),
  })
  .superRefine((value, context) => {
    if (Boolean(value.AWS_ACCESS_KEY_ID) !== Boolean(value.AWS_SECRET_ACCESS_KEY)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AWS_ACCESS_KEY_ID'],
        message: 'AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be configured together.',
      });
    }
    if (value.AWS_SESSION_TOKEN && !value.AWS_ACCESS_KEY_ID) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AWS_SESSION_TOKEN'],
        message: 'AWS_SESSION_TOKEN requires the AWS access key pair.',
      });
    }
    if (Boolean(value.GOOGLE_CLIENT_ID) !== Boolean(value.GOOGLE_CLIENT_SECRET)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['GOOGLE_CLIENT_ID'],
        message: 'Google OAuth client ID and secret must be configured together.',
      });
    }
    const smtpConfigured = Boolean(
      value.SMTP_HOST || value.SMTP_PORT || value.SMTP_USER || value.SMTP_PASSWORD || value.SMTP_FROM,
    );
    if (smtpConfigured) {
      for (const key of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'] as const) {
        if (!value[key]) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: 'All SMTP variables are required when SMTP is configured.',
          });
        }
      }
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  if (!cachedEnv) {
    const parsed = serverEnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
        .join('\n');
      throw new Error(`Invalid server environment configuration:\n${details}`);
    }

    const assetBase = new URL(parsed.data.ASSET_BASE_URL);
    if (assetBase.protocol !== 'https:' || assetBase.pathname !== '/' || assetBase.search || assetBase.hash) {
      throw new Error('Invalid server environment configuration:\nASSET_BASE_URL must be an HTTPS base URL without a path, query, or fragment.');
    }

    cachedEnv = parsed.data;
  }
  return cachedEnv;
}

export function validateServerEnv() {
  getServerEnv();
}
