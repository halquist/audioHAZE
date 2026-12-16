// Headers that tell browsers what this site may load, and who may embed it.
// Anything the site starts loading from another address has to be added here.
const helmet = require('helmet');

const BUCKET = [ // S3 uses both addresses for the same files
  'https://neoeononebucket.s3.amazonaws.com',
  'https://neoeononebucket.s3.us-east-2.amazonaws.com',
];

// The player's buttons are fetched by its icon library: the first, or else the others.
const ICONS = ['https://api.iconify.design', 'https://api.simplesvg.com', 'https://api.unisvg.com'];

module.exports = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://use.fontawesome.com'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com', 'https://use.fontawesome.com'],
      imgSrc: ["'self'", 'data:', 'blob:', ...BUCKET], // the foil draws from data: and blob:
      mediaSrc: ["'self'", ...BUCKET],
      connectSrc: ["'self'", ...ICONS],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
    },
  },
  // would refuse the songs and artwork, which S3 sends without the header it wants
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});
