-- Password login ke liye columns (agar pehle se nahi hain)
ALTER TABLE registrations ADD COLUMN pass_hash TEXT;
ALTER TABLE registrations ADD COLUMN pass_salt TEXT;
