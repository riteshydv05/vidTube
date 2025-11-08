import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import healthcheckRouter from './routes/healthcheck.routes.js';
import userRouter from './routes/user.routes.js';
import { errorHandler } from './middlewares/error.middleware.js';

const app = express();

app.use(cors({
    origin: process.env.CORS_ORIGIN,
    credentials: true
})); 

app.use(cookieParser());


//  common middlewares
app.use(express.json({
    limit: '16kb'
}));
app.use(express.urlencoded({
    extended: true,
    limit: '16kb'
}));
app.use(express.static('public'));


// route middlewares
app.use('/api/v1/healthcheck', healthcheckRouter);
app.use('/api/v1/users', userRouter);


// 404 handler for undefined routes
app.use((req, res, next) => {
    res.status(404).json({
        success: false,
        message: `Cannot ${req.method} ${req.path}`
    });
});

// error handler middleware (must be last)
app.use(errorHandler);

export { app }; 