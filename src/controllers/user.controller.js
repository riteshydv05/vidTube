import asyncHandler from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import User from "../models/user.models.js";
import { uploadToCloudinary } from "../utils/cloudinary.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import jwt from "jsonwebtoken";


const generateAccessAndRefreshTokens = async (userId) => {
    try {
        const user = await User.findById(userId);
    if(!user) {
        throw new ApiError(404, 'User not found');
    }
   const accessToken = user.generateAccessTokens();
    const refreshToken = user.generateRefreshTokens();
    
    user.refreshToken = refreshToken;
    await user.save({ validateBeforeSave: false });
    return { accessToken, refreshToken };
    } catch (error) {
        throw new ApiError(500, 'Token generation failed', [], error.message);
    }
};

const registerUser = asyncHandler(async (req, res) => {

    const { fullName, email, username, password } = req.body;
    
    console.log("Request body:", req.body);
    console.log("Request files:", req.files);
    
    //validation 
    if ([
        fullName,
        email,
        username,
        password
    ].some(field => !field || field?.trim().length === 0)) {
        throw new ApiError(400, 'All fields are required');
    }

    const existedUser = await User.findOne({ $or: [{ email }, { username }] });
    if (existedUser) {
        throw new ApiError(409, 'User with given email or username already exists');
    }

    const avatarLocalPath = req.files?.avatar?.[0]?.path;
    const coverLocalPath = req.files?.coverImage?.[0]?.path;

    if(!avatarLocalPath) {
        throw new ApiError(400, 'Avatar file is required');
    }

    const avatarUploadResponse = await uploadToCloudinary(avatarLocalPath);
    
    if (!avatarUploadResponse) {
        throw new ApiError(500, 'Failed to upload avatar to cloudinary');
    }
    
    let coverImage = null;
    if (coverLocalPath) {
        coverImage = await uploadToCloudinary(coverLocalPath);
    }



    const createUser = await User.create({
        fullName,
        email,
        username: username.toLowerCase(),
        password,
        avatar: avatarUploadResponse.secure_url,
        coverImage: coverImage?.secure_url || ""
    });

    const createdUser = await User.findById(createUser._id).select('-password -__v -updatedAt  -refreshTokens ');

    if(!createdUser) {
        throw new ApiError(500, 'User registration failed, please try again');
    }

     return res.status(201).json(new ApiResponse(201, 'User registered successfully', createdUser));
    
    
})

const loginUser = asyncHandler(async (req, res) => {
    const { username, email, password } = req.body;

    // Validate request body
    if (!email || !password) {
        throw new ApiError(400, 'Email and password are required');
    }

    // Find user by email
    const user =    User.findOne({ email, username});
    if (!user) {
        throw new ApiError(404, 'Invalid email or password');
    }

    // Check password
    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
        throw new ApiError(401, 'Invalid email or password');
    }

    // Generate tokens
    const { accessToken, refreshToken } = await generateAccessAndRefreshTokens(user._id);

    const loggedInUser = await User.findById(user._id).select('-password -__v -updatedAt  -refreshTokens ');

    const options = {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
    }

    return res
        .status(200)
        .cookie('accessToken', refreshToken, options)
        .json(new ApiResponse(200, 'Login successful', { user: loggedInUser, accessToken, refreshToken }));
});


const logoutUser = asyncHandler(async (req, res) => {
    await User.findByIdAndUpdate(req.user._id, { refreshToken: "" }, { new: true })
        const options = {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
        };
    
    return res
        .status(200)
        .cookie('accessToken', '', { ...options, maxAge: 0 })
        .cookie('refreshToken', '', { ...options, maxAge: 0 })
        .json(new ApiResponse(200, 'Logout successful'));
});


const refreshAccessToken = asyncHandler(async (req, res) => {
    const incomingRefreshToken = req.cookies?.refreshToken ||
        req.body.refreshToken;
    if (!incomingRefreshToken) {
        throw new ApiError(401, 'Refresh token is required');

    }

    try {
        const decodedToken = jwt.verify(incomingRefreshToken, process.env.REFRESH_TOKEN_SECRET);
        const user = await User.findById(decodedToken?.id);

        if (!user || user.refreshToken !== incomingRefreshToken) {
            throw new ApiError(401, 'Invalid refresh token');
        }

        const options = {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
        }

        const { accessToken, refreshToken: newRefreshToken } = await generateAccessAndRefreshTokens(user._id);

        return res
            .status(200)
            .cookie('refreshToken', newRefreshToken, options)
            .cookie('accessToken', accessToken, options)
            .json(new ApiResponse(200, 'Access token refreshed successfully', { accessToken, refreshToken: newRefreshToken }));

    } catch (error) {
        throw new ApiError(500, 'Internal Server Error while refreshing access token', [], error.message);

    }

})


const changeCurrentPassword = asyncHandler(async (req, res) => {

    const { oldPassword, newPassword } = req.body;
    const user = await User.findById(req.user?._id)
    const isPasswordValid = await user.isPasswordCorrect(oldPassword);

    if (!isPasswordValid) {
        throw new ApiError(400, 'Old password is incorrect');
    }

    user.password = newPassword;
    await user.save({ validateBeforeSave: false });
    return res.status(200).json(new ApiResponse(200, 'Password changed successfully'));


})

const getCurrentUser = asyncHandler(async (req, res) => {
    return res.status(200).json(new ApiResponse(200, 'Current user fetched successfully', req.user));
})

const updateAccountDetails = asyncHandler(async (req, res) => {
    const { fullName, email } = req.body;
    if(!fullName || !email) {
        throw new ApiError(400, 'Full name and email are required');
    }

    const user = await User.findByIdAndUpdate(
        req.user?._id,
        {
            $set: {
                fullName,
                email
            }
        },
        { new: true }).select('-password -refreshTokens ')
    
    return res.status(200).json(new ApiResponse(200, 'Account details updated successfully', user));

     

})

const updateUserAvatar = asyncHandler(async (req, res) => {
    const avatarLocalPath = req.file?.path;

    if(!avatarLocalPath) {
        throw new ApiError(400, 'Avatar file is required');
    }
    const avatar = await uploadToCloudinary(avatarLocalPath);

    if(!avatar.url) {
        throw new ApiError(500, 'Failed to upload avatar to cloudinary');
    }

    const user = await User.findByIdAndUpdate(req.user?._id, { avatar: avatar.url }, { new: true  }).select('-password -refreshTokens ');

    return res.status(200).json(new ApiResponse(200, 'User avatar updated successfully', { avatarUrl: avatar.url }));
})

const updateUserCoverImage = asyncHandler(async (req, res) => {

    const coverImageLocalPath = req.file?.path;
    if(!coverImageLocalPath) {
        throw new ApiError(400, 'Cover image file is required');
    } 
    const coverImage = await uploadToCloudinary(coverImageLocalPath);

    if(!coverImage.url) {
        throw new ApiError(500, 'Failed to upload cover image to cloudinary');
    } 

    const user = await User.findByIdAndUpdate(
        req.user?._id,
        { $set: { coverImage: coverImage.url } },
        { new: true }
    ).select('-password -refreshTokens ');

    return res.status(200).json(new ApiResponse(200, 'User cover image updated successfully', { coverImageUrl: coverImage.url }));  
})


const getUserChannelProfile = asyncHandler(async (req, res) => {
    const { username } = req.params;

    // ✅ Validate input
    if (!username?.trim()) {
        throw new ApiError(400, 'Username is required');
    }

    // ✅ Fetch channel details with aggregation
    const channel = await User.aggregate([
        {
            $match: {
                username: username.toLowerCase()
            }
        },
        {
            $lookup: {
                from: 'subscriptions',
                localField: '_id',
                foreignField: 'channel',
                as: 'subscribers'
            }
        },
        {
            $lookup: {
                from: 'subscriptions',
                localField: '_id',
                foreignField: 'subscriber',
                as: 'subscribedTo'
            }
        },
        {
            $addFields: {
                subscribersCount: { $size: '$subscribers' },
                channelsSubscribedToCount: { $size: '$subscribedTo' },
                isSubscribed: {
                    $cond: {
                        if: { $in: [req.user?._id, '$subscribers.subscriber'] },
                        then: true,
                        else: false
                    }
                }
            }
        },
        {
            $project: {
                fullName: 1,
                username: 1,
                email: 1,
                avatar: 1,
                coverImage: 1,
                subscribersCount: 1,
                channelsSubscribedToCount: 1,
                isSubscribed: 1
            }
        }
    ]);

    // ✅ Check if user/channel exists
    if (!channel?.length) {
        throw new ApiError(404, 'Channel not found');
    }

    // ✅ Send response
    return res
        .status(200)
        .json(new ApiResponse(200, channel[0], 'User channel fetched successfully'));
});


const getWatchHistory = asyncHandler(async (req, res) => {
    const userId = req.user?._id;

    if (!userId) {
        throw new ApiError(401, 'Unauthorized: User not logged in');
    }

    const userHistory = await User.aggregate([
        {
            $match: { _id: new mongoose.Types.ObjectId(userId) }
        },
        {
            $lookup: {
                from: 'videos',                 // The target collection
                localField: 'watchHistory',     // Field in User model (Array of ObjectIds)
                foreignField: '_id',            // Field in Video model
                as: 'watchHistoryData'          // New output array name
            }
        },
        {
            $project: {
                _id: 0,
                'watchHistoryData._id': 1,
                'watchHistoryData.title': 1,
                'watchHistoryData.thumbnailUrl': 1,
                'watchHistoryData.duration': 1,
                'watchHistoryData.views': 1,
                'watchHistoryData.createdAt': 1
            }
        }
    ]);

    // If no user or history found
    if (!userHistory?.length) {
        throw new ApiError(404, 'User not found or no watch history');
    }

    // Return the populated watch history array
    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                userHistory[0].watchHistoryData,
                'Watch history fetched successfully'
            )
        );
});
 





export {
    registerUser
    , loginUser
    , refreshAccessToken
    , logoutUser
    , changeCurrentPassword
    , getCurrentUser
    , updateAccountDetails
    , updateUserAvatar
    , updateUserCoverImage
    , getUserChannelProfile
    , getWatchHistory


 }