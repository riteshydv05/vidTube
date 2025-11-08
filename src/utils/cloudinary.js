import { v2 as cloudinary } from 'cloudinary'; 
import fs from 'fs'; 

const uploadToCloudinary = async (filePath) => {
  try {
      // Configure cloudinary here to ensure env vars are loaded
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET
      });

      console.log("Uploading file to Cloudinary:", filePath);
      console.log("Cloudinary config:", {
          cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
          api_key: process.env.CLOUDINARY_API_KEY ? "***SET***" : "NOT SET",
          api_secret: process.env.CLOUDINARY_API_SECRET ? "***SET***" : "NOT SET"
      });

      if (!filePath) {
          console.log("No file path provided");
          return null;
      }

      if (!fs.existsSync(filePath)) {
          console.log("File does not exist:", filePath);
          return null;
      }

      const response = await cloudinary.uploader.upload(
          filePath, {
              resource_type: "auto"
          }
      );
      
      console.log("File uploaded successfully to cloudinary:", response.secure_url);
      fs.unlinkSync(filePath); // Delete the local file after upload
      return response;

  } catch (error) {
      console.error("Cloudinary upload error:", error.message);
      console.error("Error details:", error);
      
      // Try to delete the file if it exists
      if (filePath && fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
      }
      return null;
  }
};

export { uploadToCloudinary }; 