const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
require('dotenv').config();

// Initialize Express
const app = express();
const server = http.createServer(app);

// Configure Socket.io
const io = socketIo(server, {
    cors: {
        origin: "*", // Allow all for now
        methods: ["GET", "POST"]
    }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files from frontend directory
app.use(express.static(path.join(__dirname, '../frontend')));

// Handle client-side routing
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// In-memory storage for demo (replace with Supabase in production)
let users = [];
let messages = [];

// Simple JWT secret
const JWT_SECRET = process.env.JWT_SECRET || 'chatsphere-secret-key-2024';

// API Routes

// Register User (Simplified for demo)
app.post('/api/auth/register', async (req, res) => {
    try {
        const { name, email, password } = req.body;

        // Check if user exists
        const existingUser = users.find(u => u.email === email);
        if (existingUser) {
            return res.status(400).json({
                success: false,
                error: 'User already exists'
            });
        }

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Create user
        const newUser = {
            id: Date.now().toString(),
            name,
            email,
            password: hashedPassword,
            avatar: name.substring(0, 2).toUpperCase(),
            status: 'online',
            createdAt: new Date()
        };

        users.push(newUser);

        // Generate token
        const token = jwt.sign(
            { id: newUser.id, email: newUser.email },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.status(201).json({
            success: true,
            token,
            user: {
                id: newUser.id,
                name: newUser.name,
                email: newUser.email,
                avatar: newUser.avatar,
                status: newUser.status
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: 'Registration failed'
        });
    }
});

// Login User
app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        // Find user
        const user = users.find(u => u.email === email);
        if (!user) {
            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }

        // Check password
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }

        // Update status
        user.status = 'online';
        user.lastSeen = new Date();

        // Generate token
        const token = jwt.sign(
            { id: user.id, email: user.email },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.status(200).json({
            success: true,
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                avatar: user.avatar,
                status: user.status
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: 'Login failed'
        });
    }
});

// Demo data endpoint
app.get('/api/demo/users', (req, res) => {
    const demoUsers = [
        {
            id: '1',
            name: 'Alex Johnson',
            email: 'alex@demo.com',
            avatar: 'AJ',
            status: 'online',
            lastSeen: new Date()
        },
        {
            id: '2',
            name: 'Sarah Miller',
            email: 'sarah@demo.com',
            avatar: 'SM',
            status: 'online',
            lastSeen: new Date()
        },
        {
            id: '3',
            name: 'Mike Wilson',
            email: 'mike@demo.com',
            avatar: 'MW',
            status: 'offline',
            lastSeen: new Date(Date.now() - 3600000)
        }
    ];
    
    res.json({ success: true, users: demoUsers });
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'OK', 
        timestamp: new Date(),
        usersCount: users.length,
        messagesCount: messages.length
    });
});

// Socket.io Connection Handling
const onlineUsers = new Map();

io.on('connection', (socket) => {
    console.log('New client connected:', socket.id);

    socket.on('join', (userId) => {
        socket.join(userId);
        onlineUsers.set(socket.id, userId);
        socket.broadcast.emit('user_online', { userId });
    });

    socket.on('join_chat', (chatId) => {
        socket.join(chatId);
    });

    socket.on('send_message', (data) => {
        const { chatId, message, userId } = data;
        messages.push({
            id: Date.now().toString(),
            chatId,
            userId,
            message,
            timestamp: new Date()
        });
        io.to(chatId).emit('new_message', {
            chatId,
            message: {
                id: Date.now().toString(),
                text: message,
                userId,
                timestamp: new Date()
            }
        });
    });

    socket.on('typing', ({ chatId, userId }) => {
        socket.to(chatId).emit('user_typing', { chatId, userId });
    });

    socket.on('stop_typing', ({ chatId, userId }) => {
        socket.to(chatId).emit('user_stop_typing', { chatId, userId });
    });

    socket.on('disconnect', () => {
        const userId = onlineUsers.get(socket.id);
        if (userId) {
            onlineUsers.delete(socket.id);
            socket.broadcast.emit('user_offline', { userId });
        }
        console.log('Client disconnected:', socket.id);
    });
});

// Start Server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`🌐 Frontend: http://localhost:${PORT}`);
    console.log(`📡 WebSocket: ws://localhost:${PORT}`);
    console.log(`🩺 Health check: http://localhost:${PORT}/api/health`);
});