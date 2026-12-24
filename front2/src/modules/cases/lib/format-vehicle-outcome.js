export const formatVehicleOutcome = (outcomeAt) => {
  if (!outcomeAt) return 'Sin registrar';
  // The API stores local workshop time; don't convert it to the browser's timezone.
  const [date, time] = outcomeAt.split('T');
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}${time ? ` · ${time.slice(0, 5)}` : ''}`;
};
