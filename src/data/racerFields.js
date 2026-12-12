// The registrations columns an admin can edit, with their rules and display labels.
// Plain JavaScript because racers.js (the API) validates updates with it and the admin pages build their forms and labels from it.
// Keep the option values in step with the ENUM columns in the registrations table.

/** Choices for the ENUM columns: [value stored in MySQL, label shown to people]. */
export const racerOptions = {
  bike_type: [
    ["fixed", "Fixed Gear"],
    ["single-speed", "Single Speed"],
    ["geared", "Multi Speed"],
    ["electric", "Electric Assist"],
  ],
  race_type: [
    ["stupor", "Stupor"],
    ["speed", "Speed"],
  ],
  gender_category: [
    ["open", "Open"],
    ["women", "Women"],
    ["trans", "Trans and Gender Non Conforming"],
  ],
  shirt_size: [
    ["extra-small", "Extra Small"],
    ["small", "Small"],
    ["medium", "Medium"],
    ["large", "Large"],
    ["extra-large", "Extra Large"],
  ],
  payment_method: [
    ["cash", "Cash"],
    ["venmo", "Venmo"],
    ["sponsored", "Sponsored"],
  ],
};

/**
 * Every editable column. type is "text", "email", "date", "boolean" or "enum".
 * maxLength matches the VARCHAR size. required: false means the column allows NULL (an empty value is stored as NULL).
 * racer_number, race_year, id and date_created are never editable.
 */
export const racerFields = {
  name: { label: "Name", type: "text", maxLength: 64, required: true },
  email: { label: "Email", type: "email", maxLength: 128, required: true },
  pronouns: { label: "Pronouns", type: "text", maxLength: 32, required: true },
  birthday: { label: "Birthday", type: "date", required: true },
  twin_cities_local: { label: "Twin Cities local", type: "boolean" },
  origin_city: { label: "Origin city", type: "text", maxLength: 32, required: false },
  bike_type: { label: "Bike type", type: "enum", required: true },
  race_type: { label: "Race type", type: "enum", required: true },
  gender_category: { label: "Gender category", type: "enum", required: true },
  shirt_size: { label: "Shirt size", type: "enum", required: true },
  payment_method: { label: "Payment method", type: "enum", required: true },
  racer_has_paid: { label: "Paid", type: "boolean" },
  racer_has_signed_waiver: { label: "Signed waiver", type: "boolean" },
};

/** value → label for every ENUM column, for showing stored values to people. */
export const racerLabels = Object.fromEntries(Object.entries(racerOptions).map(([column, options]) => [column, Object.fromEntries(options)]));
