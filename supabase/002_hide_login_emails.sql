-- Zag Science: sign-in is by email address only, so nobody needs to look up an email by username.
-- Stops anyone (signed in or not) from calling the old username -> email lookup.
revoke execute on function public.zag_login_email_for_username(text) from public, anon, authenticated;
