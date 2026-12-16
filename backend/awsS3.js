const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { randomUUID } = require("crypto");
const multer = require("multer");
const { keepLocally, saveLocally } = require("./utils/localUploads");

const NAME_OF_BUCKET = "neoeononebucket";
const REGION = "us-east-2"; // where the bucket is

//  make sure to set environment variables in production for:
//  AWS_ACCESS_KEY_ID
//  AWS_SECRET_ACCESS_KEY
//  and aws will automatically use those environment variables

const s3 = new S3Client({ region: REGION });

/** Saves a file to the bucket for anyone to read, and gives its address. */
const saveToBucket = async ({ Key, Body, ContentType, CacheControl }) => {
  await s3.send(new PutObjectCommand({
    Bucket: NAME_OF_BUCKET,
    Key,
    Body,
    ACL: "public-read",
    ContentType,
    CacheControl,
  }));
  return `https://${NAME_OF_BUCKET}.s3.${REGION}.amazonaws.com/${Key}`;
};

const singlePublicFileUpload = async (file) => {
  // kind: what the file was found to be (utils/uploadLimits.js), whatever its name says
  const [{ buffer, kind }] = await file;
  // the date in ms, and something random as two can arrive in the same one
  const Key = `${Date.now()}-${randomUUID()}.${kind.extension}`;
  if (keepLocally) return saveLocally(Key, buffer);
  // the address is kept in the database, to find the file by later
  return saveToBucket({ Key, Body: buffer, ContentType: kind.type });
};

const multipleMulterUpload = (nameOfKey, limits) =>
  multer({ storage: multer.memoryStorage(), limits }).fields(nameOfKey);

module.exports = {
  s3,
  NAME_OF_BUCKET,
  saveToBucket,
  singlePublicFileUpload,
  multipleMulterUpload,
};
