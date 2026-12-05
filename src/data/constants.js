export const VEHICLE_TYPES = [
  { id: 'prelata', label: 'Prelată' },
  { id: 'frigorific', label: 'Frigorific' },
  { id: 'duba', label: 'Box / Dubă' },
  { id: 'cisterna', label: 'Cisternă' },
  { id: 'platforma', label: 'Platformă' },
  { id: 'basculanta', label: 'Basculantă' },
  { id: 'container', label: 'Container' },
  { id: 'autoutilitara', label: 'Autoutilitară 3.5t' },
];

export const COUNTRIES = [
  ['RO', 'România'], ['HU', 'Ungaria'], ['DE', 'Germania'], ['AT', 'Austria'],
  ['IT', 'Italia'], ['FR', 'Franța'], ['ES', 'Spania'], ['PL', 'Polonia'],
  ['CZ', 'Cehia'], ['SK', 'Slovacia'], ['BG', 'Bulgaria'], ['GR', 'Grecia'],
  ['NL', 'Olanda'], ['BE', 'Belgia'], ['TR', 'Turcia'], ['RS', 'Serbia'],
  ['HR', 'Croația'], ['SI', 'Slovenia'], ['MD', 'Moldova'], ['UA', 'Ucraina'],
  ['DK', 'Danemarca'], ['SE', 'Suedia'], ['GB', 'Marea Britanie'], ['CH', 'Elveția'],
  ['PT', 'Portugalia'],
];

export const vehicleLabel = (id) => VEHICLE_TYPES.find((v) => v.id === id)?.label || (id ? id : 'nespecificat');
export const countryName = (code) => COUNTRIES.find((c) => c[0] === code)?.[1] || code || '';
