ALTER TABLE "User"
  ADD COLUMN "suppliesMaterial" BOOLEAN NOT NULL DEFAULT false;

-- The APE database starts empty: no old cashier profiles need their former
-- printer/paper flags or commission values translated into the new model.
ALTER TABLE "User"
  DROP COLUMN "suppliesPrinter",
  DROP COLUMN "suppliesPaper";
