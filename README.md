# PawMatch

Pet adoption for shelters: the public browses adoptable animals, adopters apply and message shelters, and shelter staff manage animals, medical records and applications, with AI help for listings and reviews.

Built with Next.js 16 (App Router), Clerk for sign-in, and Convex for the database and backend functions.

## Roles

- **Adopter**: anyone who signs up. Browses animals and shelters, applies to adopt, and only sees their own applications, messages, favorites and notifications.
- **ShelterStaff**: manages animals, medical records, applications and messages for the shelters they are assigned to.
- **Admin**: everything, plus shelters, staff assignments, users and the audit log.

Sign-up is open and makes you an Adopter. Only an Admin can grant ShelterStaff or Admin (Users page, or by assigning someone to a shelter). Browsing animals and shelters needs no special role.

## Local development

```bash
npm ci
cp .env.example .env.local   # fill in your dev Convex and Clerk values
npx convex dev               # pushes functions and keeps them in sync
npm run dev
```

## Production setup

1. **Clerk:** create a production instance on your own domain, add a JWT template named `convex`, and copy its issuer URL.
2. **Convex:** create a production deployment, then:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://clerk.<your-domain> --prod
   npx convex env set OPENROUTER_API_KEY <your-key> --prod
   npx convex env set OPENROUTER_MODEL <model-id> --prod   # optional; defaults to the free Nemotron model
   npx convex deploy
   ```
3. **Vercel:** set the variables in `.env.example` for Production, pointing at the production Convex URL and the `pk_live_`/`sk_live_` Clerk keys.
4. **First admin:** sign in once on the live site, then activate yourself from the CLI:
   ```bash
   npx convex run users:activateAdmin '{"email":"you@example.org"}' --prod
   ```
   After that, manage everyone else from the app.

Demo data: `npx convex run seed:seed` loads sample shelters, animals and users. Use it on a dev deployment only, not production.
