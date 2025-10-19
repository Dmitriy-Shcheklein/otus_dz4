const { validationResult } = require('express-validator');
const userService = require('../services/userService');

const searchUsers = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Validation failed',
        details: errors.array()
      });
    }

    const { first_name, last_name } = req.query;
    
    console.log('Search parameters:', { first_name, last_name });

    // Validate query parameters
    if (!first_name || !last_name) {
      return res.status(400).json({
        error: 'Both first_name and last_name query parameters are required'
      });
    }

    const users = await userService.searchUsers(first_name, last_name);
    console.log('Search results count:', users.length);
    
    res.status(200).json(users);
  } catch (error) {
    console.error('Error in searchUsers:', error);
    
    if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') {
      return res.status(503).json({
        error: 'Service Unavailable',
        message: 'Database connection failed'
      });
    }
    
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'An unexpected error occurred'
    });
  }
};

module.exports = {
  searchUsers
};
